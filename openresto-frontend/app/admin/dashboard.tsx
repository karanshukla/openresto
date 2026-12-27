import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
  Platform,
} from "react-native";
import { useRouter, Stack } from "expo-router";
import { getAdminDashboardStats, AdminDashboardStats, BookingSummaryDto } from "@/api/admin";
import { BookingDetailPopup } from "@/components/admin/bookings/BookingDetailPopup";
import { useAdminPhone } from "@/hooks/use-admin-phone";
import { useAppTheme } from "@/hooks/use-app-theme";
import type { ServiceNotice } from "@/components/admin/service/ServiceControls";
import { UndoBar } from "@/components/admin/tonight/UndoBar";
import { styles } from "@/styles/admin/dashboard.styles";
import Button from "@/components/common/Button";
import { CoverPacingCard } from "@/components/admin/dashboard/CoverPacingCard";
import { UpcomingDaysCard } from "@/components/admin/dashboard/UpcomingDaysCard";
import { ServiceCard } from "@/components/admin/dashboard/ServiceCard";
import { ScheduleConflictsBanner } from "@/components/admin/dashboard/ScheduleConflictsBanner";
import { MetricCard, type DashboardMetricStat } from "@/components/admin/dashboard/MetricCard";
import { OccupancyChart } from "@/components/admin/dashboard/OccupancyChart";
import { RecentBookingItem } from "@/components/admin/dashboard/RecentBookingItem";
import { fmtNumber } from "@/utils/formatters";

/** Bookings and guests; holds are not something a shift acts on. */
const PHONE_METRICS = 2;

export default function AdminDashboardScreen() {
  const { t } = useTranslation();
  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { colors, primaryColor, isDark } = useAppTheme();

  const [selectedBookingId, setSelectedBookingId] = useState<number | null>(null);
  const [notice, setNotice] = useState<ServiceNotice | null>(null);

  const isPhone = useAdminPhone();
  const isWide = Platform.OS === "web" && width >= 1024;

  const loadStats = () => {
    getAdminDashboardStats().then((data: AdminDashboardStats | null) => {
      setStats(data);
      setLoading(false);
    });
  };

  useEffect(() => {
    loadStats();
  }, []);

  const metricCards: DashboardMetricStat[] = stats
    ? [
        {
          label: t("admin.dashboard.metrics.todayBookings.label"),
          value: stats.todayCount,
          sub:
            stats.noShowCount > 0
              ? t("admin.dashboard.metrics.todayBookings.noShows", { count: stats.noShowCount })
              : t("admin.dashboard.metrics.todayBookings.stillToCome", {
                  count: stats.stillToCome,
                }),
          icon: "calendar-outline",
          accent: "#2563eb",
        },
        {
          label: t("admin.dashboard.metrics.todayGuests.label"),
          value: fmtNumber(stats.todayGuests),
          sub: t("admin.dashboard.metrics.todayGuests.sub"),
          icon: "people-outline",
          accent: "#d97706",
        },
        {
          label: t("admin.dashboard.metrics.activeHolds.label"),
          value: stats.activeHoldsCount,
          sub: t("admin.dashboard.metrics.activeHolds.sub"),
          icon: "book-outline",
          accent: primaryColor,
        },
      ]
    : [];

  const setPausedUntil = (id: number, bookingsPausedUntil: string | undefined) =>
    setStats(
      (prev) =>
        prev && {
          ...prev,
          locations: prev.locations.map((l) => (l.id === id ? { ...l, bookingsPausedUntil } : l)),
        }
    );

  const dismissNotice = useCallback(() => setNotice(null), []);

  return (
    <ThemedView style={styles.root}>
      {Platform.OS !== "web" && (
        <Stack.Screen options={{ title: t("admin.dashboard.nativeTitle") }} />
      )}
      <ScrollView
        contentContainerStyle={[styles.outer, isPhone && styles.outerPhone]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.header, isPhone && styles.headerPhone]}>
          <View>
            <ThemedText type="h1">{t("admin.dashboard.title")}</ThemedText>
            {!isPhone && (
              <ThemedText style={[styles.pageSub, { color: colors.muted }]}>
                {t("admin.dashboard.welcomeSubtitle")}
              </ThemedText>
            )}
          </View>
          <Button
            size="md"
            icon="add"
            onPress={() => router.push({ pathname: "/admin/bookings", params: { create: "1" } })}
          >
            {t("admin.bookings.newBooking")}
          </Button>
        </View>

        {loading ? (
          <ActivityIndicator
            style={styles.spinner}
            size="large"
            color={primaryColor}
            testID="dashboard-spinner"
          />
        ) : (
          <>
            <ScheduleConflictsBanner
              count={stats?.scheduleConflictsCount ?? 0}
              locationIds={stats?.scheduleConflictLocationIds ?? []}
            />
            <ServiceCard
              locations={stats?.locations ?? []}
              onPausedUntilChange={setPausedUntil}
              onExtended={loadStats}
              onNotice={setNotice}
            />
            <View style={[styles.metricsGrid, isWide && styles.metricsGridWide]}>
              {(isPhone ? metricCards.slice(0, PHONE_METRICS) : metricCards).map((stat) => (
                <MetricCard key={stat.label} stat={stat} colors={colors} compact={isPhone} />
              ))}
            </View>

            <View style={[styles.mainRow, isWide && styles.mainRowWide]}>
              <View
                style={[
                  styles.listCard,
                  { backgroundColor: colors.card, borderColor: colors.border },
                  isWide && styles.listCardWide,
                ]}
              >
                <View style={styles.listHeader}>
                  <ThemedText style={styles.cardTitle}>
                    {t("admin.dashboard.metrics.todayBookings.label")}
                  </ThemedText>
                  <Pressable
                    onPress={() => router.push("/admin/bookings")}
                    accessibilityRole="link"
                    accessibilityLabel={t("admin.dashboard.recentBookings.viewAllLabel")}
                  >
                    <ThemedText style={[styles.viewAll, { color: primaryColor }]}>
                      {t("admin.dashboard.recentBookings.viewAll")}
                    </ThemedText>
                  </Pressable>
                </View>
                {stats?.recentBookings.length === 0 ? (
                  <View style={styles.emptyRecent}>
                    <ThemedText style={[styles.emptyText, { color: colors.muted }]}>
                      {t("admin.dashboard.recentBookings.empty")}
                    </ThemedText>
                  </View>
                ) : (
                  stats?.recentBookings.map((b: BookingSummaryDto) => (
                    <RecentBookingItem
                      key={b.bookingRef}
                      booking={b}
                      colors={colors}
                      isDark={isDark}
                      onPress={() => setSelectedBookingId(b.id)}
                    />
                  ))
                )}
              </View>

              <View style={[styles.sideCol, isWide && styles.sideColWide]}>
                {!isPhone && (
                  <>
                    <CoverPacingCard pacing={stats?.pacing ?? []} />
                    <View
                      style={[
                        styles.chartCard,
                        { backgroundColor: colors.card, borderColor: colors.border },
                      ]}
                    >
                      <View style={styles.chartHeader}>
                        <ThemedText style={styles.cardTitle}>
                          {t("admin.dashboard.chart.title")}
                        </ThemedText>
                        <ThemedText style={[styles.chartSub, { color: colors.muted }]}>
                          {t("admin.dashboard.chart.last7Days")}
                        </ThemedText>
                      </View>
                      <OccupancyChart
                        primaryColor={primaryColor}
                        colors={colors}
                        isDark={isDark}
                        data={stats?.occupancyData ?? []}
                        dates={stats?.occupancyDates ?? []}
                        counts={stats?.occupancyCounts ?? []}
                      />
                    </View>
                  </>
                )}
                <UpcomingDaysCard
                  days={stats?.upcomingDays ?? []}
                  onSelect={(date) =>
                    router.push({ pathname: "/admin/bookings", params: { date } })
                  }
                />
              </View>
            </View>
          </>
        )}
      </ScrollView>

      {notice && (
        <UndoBar message={notice.message} onUndo={notice.undo} onDismiss={dismissNotice} />
      )}

      <BookingDetailPopup
        bookingId={selectedBookingId}
        onClose={() => setSelectedBookingId(null)}
        onMutated={loadStats}
      />
    </ThemedView>
  );
}
