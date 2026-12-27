import { ThemedText } from "@/components/themed-text";
import { useTranslation } from "react-i18next";
import Button from "@/components/common/Button";
import {
  getAdminBookings,
  adminDeleteBooking,
  adminLookupBookings,
  BookingDetailDto,
  BookingStatusFilter,
} from "@/api/admin";
import { fetchRestaurants, RestaurantDto } from "@/api/restaurants";
import { getHoursForDate, getPeriodsForDate } from "@/utils/openingHours";
import ConfirmModal from "@/components/common/ConfirmModal";
import AlertModal from "@/components/common/AlertModal";
import { NewBookingModal } from "@/components/admin/bookings/NewBookingModal";
import { useEffect, useRef, useState } from "react";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { useBookingsGrid } from "@/hooks/use-bookings-grid";
import { ActivityIndicator, ScrollView, useWindowDimensions, View, Platform } from "react-native";
import { useRouter, Stack, useLocalSearchParams } from "expo-router";
import { useAdminPhone } from "@/hooks/use-admin-phone";
import { useAppTheme } from "@/hooks/use-app-theme";

import { AvailabilityGrid } from "@/components/admin/bookings/AvailabilityGrid";
import { ServiceView } from "@/components/admin/bookings/ServiceView";
import { GridDateBar } from "@/components/admin/bookings/GridDateBar";
import { BookingStatusTabs } from "@/components/admin/bookings/BookingStatusTabs";
import { BookingDetailPopup } from "@/components/admin/bookings/BookingDetailPopup";
import { BookingsWideTable } from "@/components/admin/bookings/BookingsWideTable";
import { BookingsCardList } from "@/components/admin/bookings/BookingsCardList";
import { BookingsDayList } from "@/components/admin/bookings/BookingsDayList";
import { LocationPills } from "@/components/admin/locations/LocationPills";
import { BookingLookupBar } from "@/components/admin/bookings/BookingLookupBar";
import {
  defaultSortFor,
  nextSort,
  sortBookings,
  type SortKey,
  type SortState,
} from "@/components/admin/bookings/sorting";
import {
  BookingsToolbar,
  type BookingsViewMode,
} from "@/components/admin/bookings/BookingsToolbar";
import { TimetableLegend } from "@/components/admin/bookings/TimetableLegend";
import { styles } from "@/components/admin/bookings/bookings.styles";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { useErrorHandler } from "@/hooks/useErrorHandler";
import { fmtDate, isoDate } from "@/utils/formatters";
import { Icon } from "@/components/common/Icon";

/** `day` is what a phone gets in place of the three views it has no room to switch between. */
type ViewMode = BookingsViewMode | "day";

/**
 * Modes drawn from the grid fetch (sections + that day's bookings) rather than the list fetch, so
 * both have to load the grid on entry, on a location switch and after a mutation.
 */
const GRID_MODES: readonly ViewMode[] = ["timetable", "service", "day"];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function usesGrid(mode: ViewMode): boolean {
  return GRID_MODES.includes(mode);
}

export default function AdminBookingsScreen() {
  const { t } = useTranslation();
  const [restaurants, setRestaurants] = useState<RestaurantDto[]>([]);
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<number | null>(null);
  const [persistedRestaurantId, setPersistedRestaurantId] = usePersistedState<number | null>(
    "bookings:restaurantId",
    null
  );
  const [bookings, setBookings] = useState<BookingDetailDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = usePersistedState<BookingsViewMode>(
    "bookings:viewMode",
    "timetable"
  );
  const [statusFilter, setStatusFilter] = usePersistedState<BookingStatusFilter>(
    "bookings:statusFilter",
    "active"
  );
  // Sort preference persists across sessions but resets to the contextual
  // default whenever the status filter changes (see effect below) — so the
  // "past" tab still defaults to most-recent-first, etc.
  const [sort, setSort] = usePersistedState<SortState>(
    "bookings:sort",
    defaultSortFor(statusFilter)
  );

  const [selectedBookingId, setSelectedBookingId] = useState<number | null>(null);
  const [cancelTarget, setCancelTarget] = useState<BookingDetailDto | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);
  const { errorMessage, showError, clearError } = useErrorHandler();
  const [refreshKey, setRefreshKey] = useState(0);
  const [focusedRowId, setFocusedRowId] = useState<number | null>(null);
  const [detailInitialFocus, setDetailInitialFocus] = useState<"extend" | undefined>(undefined);

  const [lookupQuery, setLookupQuery] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupStatus, setLookupStatus] = useState<"idle" | "not_found" | "multiple">("idle");

  const router = useRouter();
  const {
    create,
    query: queryParam,
    restaurantId: restaurantIdParam,
    date: dateParam,
  } = useLocalSearchParams<{
    create?: string;
    query?: string;
    restaurantId?: string;
    date?: string;
  }>();
  const searchQuery = queryParam || null;
  const isPhone = useAdminPhone();

  // A search matches across every location and every date, which is exactly what the timetable
  // cannot draw — it renders one location on one day. So a search forces the list regardless of
  // the persisted toggle, and the location chips, status tabs and view toggle come down with it:
  // the search fetch ignores all three, so leaving them up offers filters that do nothing.
  const effectiveViewMode: ViewMode = searchQuery ? "list" : isPhone ? "day" : viewMode;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (create === "1") setShowNewModal(true);
  }, [create]);

  const { colors, isDark, primaryColor: PRIMARY } = useAppTheme();
  const { width } = useWindowDimensions();

  const {
    gridDate,
    gridSections,
    gridBookings,
    gridLoading,
    loadGrid,
    handleGridDateChange,
    selectGridDate,
    resetToToday,
  } = useBookingsGrid({ restaurantId: selectedRestaurantId, viewMode: effectiveViewMode });

  // The list has no single day to show, so a link to a date opens the timetable instead.
  useEffect(() => {
    if (!dateParam || !ISO_DATE.test(dateParam)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setViewMode((mode) => (usesGrid(mode) ? mode : "timetable"));
    selectGridDate(dateParam);
    // Follows the link only; a later location switch must not jump back to its date.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateParam]);

  const selectedRestaurant = restaurants.find((r) => r.id === selectedRestaurantId);
  const gridDayHours = getHoursForDate(selectedRestaurant ?? {}, isoDate(gridDate));
  const gridPeriods = getPeriodsForDate(selectedRestaurant ?? {}, isoDate(gridDate));
  const openTime = gridDayHours.open;
  const closeTime = gridDayHours.close;
  const timezone = selectedRestaurant?.timezone ?? "UTC";

  const borderColor = colors.border;
  const cardBg = colors.card;
  const mutedColor = colors.muted;
  const isWide = width >= 640;

  useEffect(() => {
    let cancelled = false;
    fetchRestaurants().then((data) => {
      if (cancelled) return;
      setRestaurants(data);
      const paramId = restaurantIdParam ? parseInt(restaurantIdParam, 10) : NaN;
      const paramMatch = !isNaN(paramId) && data.find((r) => r.id === paramId);
      const persistedMatch =
        !paramMatch && persistedRestaurantId != null
          ? data.find((r) => r.id === persistedRestaurantId)
          : undefined;
      const nextId = paramMatch
        ? paramMatch.id
        : persistedMatch
          ? persistedMatch.id
          : (data[0]?.id ?? null);
      setSelectedRestaurantId(nextId);
      setPersistedRestaurantId(nextId);
    });
    return () => {
      cancelled = true;
    };
    // persistedRestaurantId seeds the initial selection only; omitting it avoids a refetch loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restaurantIdParam]);

  useEffect(() => {
    if (searchQuery) {
      let cancelled = false;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLoading(true);
      getAdminBookings(undefined, undefined, "all", searchQuery).then((b) => {
        if (!cancelled) {
          setBookings(b);
          setLoading(false);
        }
      });
      return () => {
        cancelled = true;
      };
    }
    if (!selectedRestaurantId) return;
    let cancelled = false;

    setLoading(true);
    getAdminBookings(selectedRestaurantId, undefined, statusFilter).then((b) => {
      if (!cancelled) {
        setBookings(b);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [statusFilter, selectedRestaurantId, searchQuery, refreshKey]);

  const handleSelectRestaurant = (id: number) => {
    if (id === selectedRestaurantId) return;
    setSelectedRestaurantId(id);
    setPersistedRestaurantId(id);
  };

  // When the user switches status filter, reset the sort to that tab's
  // contextual default (e.g. past = most-recent-first). We deliberately do NOT
  // fire on the initial mount — a sort preference persisted from a previous
  // session should survive reload. `prevStatusFilter` starts undefined, so the
  // first (mount) run is skipped; subsequent real changes trigger the reset.
  const prevStatusFilter = useRef<BookingStatusFilter | undefined>(undefined);
  useEffect(() => {
    const prev = prevStatusFilter.current;
    prevStatusFilter.current = statusFilter;
    if (prev === undefined || prev === statusFilter) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSort(defaultSortFor(statusFilter));
  }, [statusFilter, setSort]);

  const reconcileAfterBookingMutation = () => {
    setRefreshKey((key) => key + 1);
    if (selectedRestaurantId && usesGrid(effectiveViewMode)) {
      loadGrid(selectedRestaurantId, gridDate);
    }
  };

  const sorted = sortBookings(bookings, sort);

  const handleSortChange = (key: SortKey) => setSort((prev) => nextSort(prev, key));

  // Only wired via useKeyboardShortcuts below when sorted.length > 0, so
  // sorted is guaranteed non-empty whenever this actually runs.
  const moveRowFocus = (delta: number) => {
    setFocusedRowId((current) => {
      const idx = current == null ? -1 : sorted.findIndex((b) => b.id === current);
      const nextIdx = Math.min(Math.max(idx + delta, 0), sorted.length - 1);
      return sorted[nextIdx].id;
    });
  };

  const openBooking = (id: number, focus?: "extend") => {
    setDetailInitialFocus(focus);
    setSelectedBookingId(id);
  };

  const openFocusedRow = (focus?: "extend") => {
    if (focusedRowId != null) openBooking(focusedRowId, focus);
  };

  // Suppressed whenever a booking popup or modal is already open — otherwise
  // a stray j/k/Enter/e keypress (e.g. focus left on a non-text Pressable
  // inside the open popup) can silently reassign selectedBookingId and swap
  // which booking the popup displays underneath the user, with no visible
  // cue (issue #140 review, Concern 1).
  const listShortcutsBlocked = selectedBookingId !== null || showNewModal || !!cancelTarget;

  useKeyboardShortcuts(
    effectiveViewMode === "list" && sorted.length > 0 && !listShortcutsBlocked
      ? {
          j: () => moveRowFocus(1),
          ArrowDown: () => moveRowFocus(1),
          k: () => moveRowFocus(-1),
          ArrowUp: () => moveRowFocus(-1),
          Enter: (e) => {
            if (focusedRowId == null) return;
            // Prevent the browser from dispatching a synthetic click to whatever <button>
            // react-native-web's ModalFocusTrap focuses as BookingDetailPopup mounts.
            e.preventDefault();
            openFocusedRow();
          },
          e: () => openFocusedRow("extend"),
        }
      : {}
  );

  const handleLookup = async () => {
    const q = lookupQuery.trim();
    if (!q) return;
    setLookupLoading(true);
    setLookupStatus("idle");
    try {
      const results = await adminLookupBookings(q);
      if (results.length === 0) {
        setLookupStatus("not_found");
      } else if (results.length === 1) {
        setLookupQuery("");
        setSelectedBookingId(results[0].id);
      } else {
        setLookupStatus("multiple");
        router.replace({ pathname: "/admin/bookings", params: { query: q } });
      }
    } finally {
      setLookupLoading(false);
    }
  };

  const todayCount = bookings.filter((b) => {
    const bd = new Date(b.date);
    const today = new Date();
    return (
      bd.getDate() === today.getDate() &&
      bd.getMonth() === today.getMonth() &&
      bd.getFullYear() === today.getFullYear()
    );
  }).length;

  const lookupBar = (
    <BookingLookupBar
      query={lookupQuery}
      loading={lookupLoading}
      status={lookupStatus}
      onQueryChange={(t) => {
        setLookupQuery(t);
        if (lookupStatus !== "idle") setLookupStatus("idle");
      }}
      onSubmit={handleLookup}
      borderColor={colors.border}
      inputBg={colors.input}
      textColor={colors.text}
      placeholderColor={colors.muted}
      primaryColor={PRIMARY}
    />
  );

  const headerAction = searchQuery ? (
    <Button
      variant="secondary"
      tone="neutral"
      size="md"
      icon="close-outline"
      onPress={() => router.replace("/admin/bookings")}
      accessibilityLabel={t("admin.bookings.clearSearchLabel")}
    >
      {t("admin.bookings.clearSearch")}
    </Button>
  ) : (
    <Button
      size="md"
      icon="add-outline"
      onPress={() => setShowNewModal(true)}
      accessibilityLabel={t("admin.bookings.newBookingLabel")}
    >
      {t("admin.bookings.newBooking")}
    </Button>
  );

  return (
    <ScrollView contentContainerStyle={[styles.container, isPhone && styles.containerPhone]}>
      {Platform.OS !== "web" && (
        <Stack.Screen
          options={{
            title: usesGrid(effectiveViewMode)
              ? fmtDate(gridDate)
              : statusFilter === "past"
                ? t("admin.bookings.screenTitle.past")
                : statusFilter === "cancelled"
                  ? t("admin.bookings.screenTitle.cancelled")
                  : statusFilter === "noshow"
                    ? t("admin.bookings.screenTitle.noShow")
                    : t("admin.bookings.screenTitle.live"),
          }}
        />
      )}

      <View style={styles.pageHeader}>
        <View style={{ flex: 1 }}>
          <ThemedText style={styles.pageTitle}>
            {searchQuery ? t("admin.bookings.searchResultsTitle") : t("admin.bookings.pageTitle")}
          </ThemedText>
          {(searchQuery || !isPhone) && (
            <ThemedText style={[styles.pageSub, { color: mutedColor }]}>
              {searchQuery
                ? t("admin.bookings.searchResultsCount", {
                    count: bookings.length,
                    query: searchQuery,
                  })
                : viewMode === "timetable"
                  ? fmtDate(gridDate)
                  : t("admin.bookings.totalTodaySummary", {
                      total: bookings.length,
                      today: todayCount,
                    })}
            </ThemedText>
          )}
        </View>

        <View style={styles.headerControls}>
          {!isPhone && lookupBar}
          {headerAction}
        </View>
      </View>
      {isPhone && lookupBar}

      {!searchQuery && isPhone && restaurants.length > 1 && (
        <LocationPills
          restaurants={restaurants}
          selectedId={selectedRestaurantId}
          onSelect={handleSelectRestaurant}
        />
      )}

      {!searchQuery && !isPhone && (
        <BookingsToolbar
          restaurants={restaurants}
          selectedRestaurantId={selectedRestaurantId}
          viewMode={viewMode}
          isWide={isWide}
          borderColor={borderColor}
          cardBg={cardBg}
          mutedColor={mutedColor}
          primaryColor={PRIMARY}
          onSelectRestaurant={handleSelectRestaurant}
          onSelectViewMode={setViewMode}
        >
          {effectiveViewMode === "list" && (
            <BookingStatusTabs
              value={statusFilter}
              onChange={setStatusFilter}
              borderColor={borderColor}
              cardBg={cardBg}
              mutedColor={mutedColor}
              primaryColor={PRIMARY}
            />
          )}
        </BookingsToolbar>
      )}

      {loading && effectiveViewMode === "list" ? (
        <ActivityIndicator style={styles.spinner} size="large" color={PRIMARY} />
      ) : usesGrid(effectiveViewMode) ? (
        <View style={[styles.gridCard, { backgroundColor: cardBg, borderColor }]}>
          <GridDateBar
            date={gridDate}
            onChangeDay={handleGridDateChange}
            onSelectDate={selectGridDate}
            onResetToToday={resetToToday}
            borderColor={borderColor}
            primaryColor={PRIMARY}
          />

          {gridLoading ? (
            <ActivityIndicator style={{ padding: 40 }} size="large" color={PRIMARY} />
          ) : effectiveViewMode === "day" ? (
            gridBookings.length === 0 ? (
              <ThemedText style={[styles.dayEmpty, { color: mutedColor }]}>
                {t("admin.bookings.emptyState")}
              </ThemedText>
            ) : (
              <BookingsDayList
                bookings={sortBookings(gridBookings, { key: "date", dir: "asc" })}
                timezone={timezone}
                onOpenBooking={(id) => openBooking(id)}
              />
            )
          ) : effectiveViewMode === "service" ? (
            <ServiceView
              sections={gridSections}
              bookings={gridBookings}
              onBookingPress={(b) => openBooking(b.id)}
              groups={selectedRestaurant?.groups ?? []}
              openTime={openTime}
              closeTime={closeTime}
              timezone={timezone}
              defaultDurationMinutes={selectedRestaurant?.defaultBookingDurationMinutes ?? 90}
              gridDateIso={isoDate(gridDate)}
              dateLabel={fmtDate(gridDate)}
            />
          ) : (
            <>
              <TimetableLegend
                borderColor={borderColor}
                mutedColor={mutedColor}
                primaryColor={PRIMARY}
                errorColor={colors.error}
              />
              <AvailabilityGrid
                sections={gridSections}
                bookings={gridBookings}
                isDark={isDark}
                onBookingPress={(b) => openBooking(b.id)}
                groups={selectedRestaurant?.groups ?? []}
                openTime={openTime}
                closeTime={closeTime}
                periods={gridPeriods}
                timezone={timezone}
                defaultDurationMinutes={selectedRestaurant?.defaultBookingDurationMinutes ?? 90}
                gridDateIso={isoDate(gridDate)}
                dateLabel={fmtDate(gridDate)}
              />
            </>
          )}
        </View>
      ) : sorted.length === 0 ? (
        <View style={styles.emptyState}>
          <Icon name="calendar-outline" size={40} color={mutedColor} />
          <ThemedText style={[styles.emptyText, { color: mutedColor }]}>
            {t("admin.bookings.emptyState")}
          </ThemedText>
          <Button
            size="md"
            icon="add-outline"
            style={styles.emptyStateAction}
            onPress={() => setShowNewModal(true)}
            accessibilityLabel={t("admin.bookings.newBookingLabel")}
          >
            {t("admin.bookings.newBooking")}
          </Button>
        </View>
      ) : isWide ? (
        <BookingsWideTable
          bookings={sorted}
          focusedRowId={focusedRowId}
          onOpenBooking={(id) => openBooking(id)}
          onCancelBooking={(b) => setCancelTarget(b)}
          sort={sort}
          onSortChange={handleSortChange}
          borderColor={borderColor}
          cardBg={cardBg}
          mutedColor={mutedColor}
          isDark={isDark}
          primaryColor={PRIMARY}
        />
      ) : (
        <BookingsCardList
          bookings={sorted}
          focusedRowId={focusedRowId}
          onOpenBooking={(id) => openBooking(id)}
          sort={sort}
          onSortChange={handleSortChange}
          borderColor={borderColor}
          cardBg={cardBg}
          mutedColor={mutedColor}
          isDark={isDark}
          primaryColor={PRIMARY}
        />
      )}

      <BookingDetailPopup
        bookingId={selectedBookingId}
        onClose={() => {
          setSelectedBookingId(null);
          setDetailInitialFocus(undefined);
        }}
        onMutated={reconcileAfterBookingMutation}
        initialFocus={detailInitialFocus}
      />

      <NewBookingModal
        visible={showNewModal}
        initialRestaurantId={
          selectedRestaurantId ??
          (restaurantIdParam && !Number.isNaN(parseInt(restaurantIdParam, 10))
            ? parseInt(restaurantIdParam, 10)
            : persistedRestaurantId)
        }
        initialDate={usesGrid(effectiveViewMode) ? isoDate(gridDate) : undefined}
        onClose={() => setShowNewModal(false)}
        onCreated={(id) => {
          setShowNewModal(false);
          setSelectedBookingId(id);
          reconcileAfterBookingMutation();
        }}
      />

      <ConfirmModal
        visible={!!cancelTarget}
        title={t("admin.bookings.cancelBookingTitle")}
        message={t("admin.bookings.detail.cancelBookingConfirmMessage")}
        confirmLabel={t("admin.bookings.cancelBookingTitle")}
        cancelLabel={t("admin.bookings.keep")}
        destructive
        onConfirm={async () => {
          if (!cancelTarget) return;
          const id = cancelTarget.id;
          setCancelTarget(null);
          try {
            await adminDeleteBooking(id);
            reconcileAfterBookingMutation();
          } catch (err) {
            showError(err);
          }
        }}
        onCancel={() => setCancelTarget(null)}
      />

      <AlertModal
        visible={errorMessage !== null}
        title={t("errors.title")}
        message={errorMessage ?? ""}
        onClose={clearError}
      />
    </ScrollView>
  );
}
