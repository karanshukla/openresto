import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, View, Platform } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import Button from "@/components/common/Button";
import { fetchRestaurants, createRestaurant, RestaurantDto } from "@/api/restaurants";
import {
  adminGetRestaurants,
  adminSetRestaurantArchived,
  AdminRestaurantSummary,
} from "@/api/admin";
import { useAppTheme } from "@/hooks/use-app-theme";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { useSettingsTab } from "@/hooks/use-settings-tab";
import { useCan } from "@/context/AuthContext";

import { LocationCard } from "@/components/admin/settings/LocationCard";
import { LOCATION_TABS } from "@/components/admin/settings/locationTabs";
import { AddLocationForm } from "@/components/admin/locations/AddLocationForm";
import { ServiceControls, type ServiceNotice } from "@/components/admin/service/ServiceControls";
import { UndoBar } from "@/components/admin/tonight/UndoBar";
import { LocationPills } from "@/components/admin/locations/LocationPills";
import { ArchiveLocationRow } from "@/components/admin/locations/ArchiveLocationRow";
import { ArchivedLocationPanel } from "@/components/admin/locations/ArchivedLocationPanel";
import { ScheduleConflictsPanel } from "@/components/admin/locations/ScheduleConflictsPanel";
import { BookingDetailPopup } from "@/components/admin/bookings/BookingDetailPopup";
import { styles } from "@/components/admin/settings/settings.styles";
import { Icon } from "@/components/common/Icon";

function locationCountSummary(activeCount: number, archivedCount: number, t: TFunction): string {
  if (activeCount + archivedCount === 0) return t("admin.locations.summary.none");
  if (archivedCount > 0) {
    return t("admin.locations.summary.withArchived", {
      active: activeCount,
      archived: archivedCount,
    });
  }
  return t("admin.locations.summary.activeOnly", { count: activeCount });
}

export default function AdminLocationsScreen() {
  const { t } = useTranslation();
  const { location, tab: requestedTab } = useLocalSearchParams<{
    location?: string;
    tab?: string;
  }>();
  const requestedId = location ? Number(location) : null;
  const [restaurants, setRestaurants] = useState<RestaurantDto[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [persistedSelectedId, setPersistedSelectedId] = usePersistedState<number | null>(
    "locations:selectedId",
    null
  );
  const [tab, selectTab] = useSettingsTab("locations:tab", LOCATION_TABS, requestedTab);
  const [loading, setLoading] = useState(true);
  const [addingLocation, setAddingLocation] = useState(false);
  const [newLocationName, setNewLocationName] = useState("");
  const [savingLocation, setSavingLocation] = useState(false);
  const [allRestaurants, setAllRestaurants] = useState<AdminRestaurantSummary[]>([]);
  const [archiving, setArchiving] = useState(false);
  const [archiveFailed, setArchiveFailed] = useState(false);
  const [deletedName, setDeletedName] = useState<string | null>(null);
  // The location form autosaves, so there is no submit to hang a re-read off; bumping this on
  // every committed patch is what makes the schedule-conflict panel reflect the edit just made.
  const [scheduleRevision, setScheduleRevision] = useState(0);
  const [conflictBookingId, setConflictBookingId] = useState<number | null>(null);
  const [serviceNotice, setServiceNotice] = useState<ServiceNotice | null>(null);
  const [dragSpacerHeight, setDragSpacerHeight] = useState(0);

  const { colors, isDark, primaryColor } = useAppTheme();
  const borderColor = colors.border;
  const cardBg = colors.card;
  const mutedColor = colors.muted;
  const canDeleteLocation = useCan("delete:location");

  function patchRestaurant(id: number, patch: Partial<RestaurantDto>) {
    setRestaurants((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    setScheduleRevision((n) => n + 1);
    // The pills read the admin list, so a rename has to reach it or the selector keeps
    // showing the old name until the next load.
    if (patch.name !== undefined) {
      setAllRestaurants((prev) =>
        prev.map((r) => (r.id === id ? { ...r, name: patch.name as string } : r))
      );
    }
  }

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchRestaurants(), adminGetRestaurants()]).then(([active, all]) => {
      if (cancelled) return;
      setRestaurants(active);
      // A caller that names a location outranks the remembered one: the dashboard's stranded-
      // bookings banner sends the admin here to act on a specific location, and opening on
      // whichever one they last edited would report an all-clear over the top of the problem.
      const requestedMatch =
        requestedId != null ? all.find((r) => r.id === requestedId) : undefined;
      const persistedMatch =
        persistedSelectedId != null ? all.find((r) => r.id === persistedSelectedId) : undefined;
      const nextId = (requestedMatch ?? persistedMatch)?.id ?? all[0]?.id ?? null;
      if (nextId !== null) setSelectedId(nextId);
      setPersistedSelectedId(nextId);
      setAllRestaurants(all);
      setLoading(false);
    });
    /* istanbul ignore next */
    return () => {
      cancelled = true;
    };
    // persistedSelectedId and requestedId seed the initial selection only; omitting them avoids
    // a refetch loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedSummary = allRestaurants.find((r) => r.id === selectedId) ?? null;
  const isArchived = selectedSummary?.isArchived ?? false;
  // Archived locations are absent from the editable list, so this is null for them by design.
  const selectedRestaurant = isArchived
    ? null
    : (restaurants.find((r) => r.id === selectedId) ?? null);
  const archivedCount = allRestaurants.filter((r) => r.isArchived).length;

  const dismissServiceNotice = useCallback(() => setServiceNotice(null), []);

  const selectAndRemember = (id: number | null) => {
    setSelectedId(id);
    setPersistedSelectedId(id);
  };

  const setPausedUntil = (id: number, bookingsPausedUntil: string | undefined) =>
    setAllRestaurants((prev) => prev.map((r) => (r.id === id ? { ...r, bookingsPausedUntil } : r)));

  function handleSelectLocation(id: number) {
    selectAndRemember(id);
    setArchiveFailed(false);
    setDeletedName(null);
  }

  async function handleSetArchived(id: number, archived: boolean) {
    setArchiving(true);
    setArchiveFailed(false);
    const ok = await adminSetRestaurantArchived(id, archived);
    if (!ok) {
      setArchiving(false);
      setArchiveFailed(true);
      return;
    }
    setAllRestaurants((prev) =>
      prev.map((r) => (r.id === id ? { ...r, isArchived: archived } : r))
    );
    // The editable list is active-only, so both directions need it back from the server:
    // archiving drops the row, restoring brings back a record this screen never held.
    const active = await fetchRestaurants();
    setRestaurants(active);
    setArchiving(false);
  }

  function handleDeleted(id: number) {
    const deleted = allRestaurants.find((r) => r.id === id);
    const remaining = allRestaurants.filter((r) => r.id !== id);
    setAllRestaurants(remaining);
    setRestaurants((prev) => prev.filter((r) => r.id !== id));
    selectAndRemember(remaining.length > 0 ? remaining[0].id : null);
    setDeletedName(deleted?.name ?? null);
  }

  if (loading) {
    return (
      <ThemedView style={styles.center}>
        <ActivityIndicator size="large" color={primaryColor} />
      </ThemedView>
    );
  }

  return (
    <>
      <ScrollView contentContainerStyle={styles.container}>
        {Platform.OS !== "web" && (
          <Stack.Screen options={{ title: t("admin.locations.pageTitle") }} />
        )}

        <View style={styles.pageHeader}>
          <View style={{ gap: 2 }}>
            <ThemedText type="h1">{t("admin.locations.pageTitle")}</ThemedText>
            <ThemedText style={[styles.pageSub, { color: mutedColor }]}>
              {locationCountSummary(allRestaurants.length - archivedCount, archivedCount, t)}
            </ThemedText>
          </View>
          <Button
            size="md"
            icon="add"
            onPress={() => setAddingLocation(true)}
            disabled={addingLocation}
            accessibilityLabel={t("admin.locations.addLocation")}
          >
            {t("admin.locations.addLocation")}
          </Button>
        </View>

        {deletedName && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Icon name="checkmark-circle-outline" size="lg" color={colors.success} />
            <ThemedText style={{ fontSize: 13, color: mutedColor }}>
              {t("admin.locations.deletedNotice", { name: deletedName })}
            </ThemedText>
          </View>
        )}

        {addingLocation && (
          <AddLocationForm
            value={newLocationName}
            saving={savingLocation}
            isDark={isDark}
            mutedColor={mutedColor}
            primaryColor={primaryColor}
            onValueChange={setNewLocationName}
            onSubmit={async () => {
              if (!newLocationName.trim()) return;
              setSavingLocation(true);
              const created = await createRestaurant(newLocationName.trim());
              setSavingLocation(false);
              if (created) {
                setRestaurants((prev) => [...prev, { ...created, sections: [] }]);
                setAllRestaurants((prev) => [...prev, { id: created.id, name: created.name }]);
                selectAndRemember(created.id);
                selectTab("details");
              }
              setNewLocationName("");
              setAddingLocation(false);
            }}
            onCancel={() => {
              setAddingLocation(false);
              setNewLocationName("");
            }}
          />
        )}

        {allRestaurants.length > 0 && (
          <LocationPills
            restaurants={allRestaurants}
            selectedId={selectedId}
            onSelect={handleSelectLocation}
          />
        )}

        {selectedRestaurant && selectedSummary && (
          <View
            style={[styles.secCard, styles.serviceCard, { backgroundColor: cardBg, borderColor }]}
          >
            <ServiceControls
              key={selectedSummary.id}
              location={selectedSummary}
              heading={t("admin.service.cardTitle")}
              onPausedUntilChange={(until) => setPausedUntil(selectedSummary.id, until)}
              onNotice={setServiceNotice}
            />
          </View>
        )}

        {allRestaurants.length === 0 ? (
          <View
            style={{
              alignItems: "center",
              justifyContent: "center",
              paddingVertical: 72,
              gap: 12,
            }}
          >
            <View
              style={{
                width: 64,
                height: 64,
                borderRadius: 32,
                borderWidth: 1,
                borderColor,
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 4,
              }}
            >
              <Icon name="storefront-outline" size={28} color={mutedColor} />
            </View>
            <ThemedText style={{ fontSize: 16, fontWeight: "700", textAlign: "center" }}>
              {t("admin.locations.empty.title")}
            </ThemedText>
            <ThemedText
              style={{
                fontSize: 14,
                color: mutedColor,
                textAlign: "center",
                maxWidth: 280,
                lineHeight: 22,
              }}
            >
              {t("admin.locations.empty.subtitle")}
            </ThemedText>
          </View>
        ) : selectedSummary && isArchived ? (
          <View style={[styles.secCard, { backgroundColor: cardBg, borderColor }]}>
            <ArchivedLocationPanel
              id={selectedSummary.id}
              name={selectedSummary.name}
              restoring={archiving}
              restoreFailed={archiveFailed}
              onRestore={() => handleSetArchived(selectedSummary.id, false)}
              canDelete={canDeleteLocation}
              onDeleted={handleDeleted}
            />
          </View>
        ) : selectedRestaurant ? (
          <View style={styles.section}>
            <LocationCard
              key={selectedRestaurant.id}
              restaurant={selectedRestaurant}
              onSaved={(patch) => patchRestaurant(selectedRestaurant.id, patch)}
              onDragSpacerChange={setDragSpacerHeight}
              upcomingBookingsCount={selectedSummary?.upcomingBookingsCount ?? 0}
              isDark={isDark}
              borderColor={borderColor}
              mutedColor={mutedColor}
              tab={tab}
              onSelectTab={selectTab}
              scheduleNotice={
                <ScheduleConflictsPanel
                  restaurantId={selectedRestaurant.id}
                  timezone={selectedRestaurant.timezone ?? "UTC"}
                  refreshKey={scheduleRevision}
                  onOpenBooking={setConflictBookingId}
                  borderColor={borderColor}
                  mutedColor={mutedColor}
                  cardBg={cardBg}
                />
              }
              archiveCard={
                <View style={[styles.secCard, { backgroundColor: cardBg, borderColor }]}>
                  <ArchiveLocationRow
                    name={selectedRestaurant.name}
                    upcomingBookingsCount={selectedSummary?.upcomingBookingsCount ?? 0}
                    archiving={archiving}
                    failed={archiveFailed}
                    onArchive={() => handleSetArchived(selectedRestaurant.id, true)}
                  />
                </View>
              }
            />
          </View>
        ) : null}
        <View style={{ height: dragSpacerHeight }} />
      </ScrollView>
      {serviceNotice && (
        <UndoBar
          message={serviceNotice.message}
          onUndo={serviceNotice.undo}
          onDismiss={dismissServiceNotice}
        />
      )}
      <BookingDetailPopup
        bookingId={conflictBookingId}
        onClose={() => setConflictBookingId(null)}
        // A booking moved or cancelled out of the conflict is one the panel should stop listing.
        onMutated={() => setScheduleRevision((n) => n + 1)}
      />
    </>
  );
}
