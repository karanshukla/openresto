import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { useEffect, useState } from "react";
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
import { useAppTheme } from "@/hooks/use-app-theme";
import { theme } from "@/theme/theme";
import RestaurantActionModal from "@/components/admin/bookings/RestaurantActionModal";
import AlertModal from "@/components/common/AlertModal";
import { styles } from "@/styles/admin/dashboard.styles";
import Button from "@/components/common/Button";
import { ButtonRow } from "@/components/common/ButtonRow";
import { CoverPacingCard } from "@/components/admin/dashboard/CoverPacingCard";
import { ScheduleConflictsBanner } from "@/components/admin/dashboard/ScheduleConflictsBanner";
import { MetricCard, type DashboardMetricStat } from "@/components/admin/dashboard/MetricCard";
import { OccupancyChart } from "@/components/admin/dashboard/OccupancyChart";
import { RecentBookingItem } from "@/components/admin/dashboard/RecentBookingItem";
import { fmtNumber } from "@/utils/formatters";

export default function AdminDashboardScreen() {
  const { t } = useTranslation();
  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { colors, primaryColor, isDark } = useAppTheme();

  const [selectedBookingId, setSelectedBookingId] = useState<number | null>(null);
  const [actionModalVisible, setActionModalVisible] = useState(false);
  const [actionType, setActionType] = useState<"pause" | "extend">("pause");
  const [alertVisible, setAlertVisible] = useState(false);
  const [alertMessage, setAlertMessage] = useState("");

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
        {
          label: t("admin.dashboard.metrics.restaurantStatus.label"),
          value:
            stats.pausedCount > 0
              ? t("admin.dashboard.metrics.restaurantStatus.paused")
              : t("admin.dashboard.metrics.restaurantStatus.active"),
          sub:
            stats.pausedCount > 0
              ? t("admin.dashboard.metrics.restaurantStatus.subPaused", {
                  count: stats.pausedCount,
                })
              : t("admin.dashboard.metrics.restaurantStatus.subActive"),
          icon: stats.pausedCount > 0 ? "pause-circle-outline" : "checkmark-circle-outline",
          accent: stats.pausedCount > 0 ? theme.colors.error : theme.colors.success,
        },
      ]
    : [];

  const openAction = (type: "pause" | "extend") => {
    setActionType(type);
    setActionModalVisible(true);
  };

  return (
    <ThemedView style={styles.root}>
      {Platform.OS !== "web" && (
        <Stack.Screen options={{ title: t("admin.dashboard.nativeTitle") }} />
      )}
      <ScrollView contentContainerStyle={styles.outer} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <View>
            <ThemedText type="h1">{t("admin.dashboard.title")}</ThemedText>
            <ThemedText style={[styles.pageSub, { color: colors.muted }]}>
              {t("admin.dashboard.welcomeSubtitle")}
            </ThemedText>
          </View>
          <ButtonRow style={styles.headerActions}>
            <Button
              variant="secondary"
              tone="neutral"
              size="md"
              icon="time-outline"
              onPress={() => openAction("extend")}
            >
              {t("admin.bookings.restaurantAction.title.extend")}
            </Button>
            <Button
              variant="secondary"
              tone="neutral"
              size="md"
              icon="pause-circle-outline"
              onPress={() => openAction("pause")}
            >
              {t("admin.bookings.restaurantAction.title.pause")}
            </Button>
            <Button
              size="md"
              icon="add"
              onPress={() => router.push({ pathname: "/admin/bookings", params: { create: "1" } })}
            >
              {t("admin.bookings.newBooking")}
            </Button>
          </ButtonRow>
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
            <View style={[styles.metricsGrid, isWide && styles.metricsGridWide]}>
              {metricCards.map((stat) => (
                <MetricCard key={stat.label} stat={stat} colors={colors} />
              ))}
            </View>

            <View style={[styles.mainRow, isWide && styles.mainRowWide]}>
              <View style={[styles.primaryCol, isWide && styles.primaryColWide]}>
                <View
                  style={[
                    styles.listCard,
                    { backgroundColor: colors.card, borderColor: colors.border },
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
                <CoverPacingCard pacing={stats?.pacing ?? []} />
              </View>

              <View
                style={[
                  styles.chartCard,
                  { backgroundColor: colors.card, borderColor: colors.border },
                  isWide && styles.chartCardWide,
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
            </View>
          </>
        )}
      </ScrollView>

      <RestaurantActionModal
        visible={actionModalVisible}
        actionType={actionType}
        onClose={() => {
          setActionModalVisible(false);
          loadStats();
        }}
        onSuccess={(msg) => {
          setAlertMessage(msg);
          setAlertVisible(true);
        }}
      />

      <AlertModal
        visible={alertVisible}
        title={t("admin.dashboard.successTitle")}
        message={alertMessage}
        onClose={() => setAlertVisible(false)}
      />

      <BookingDetailPopup
        bookingId={selectedBookingId}
        onClose={() => setSelectedBookingId(null)}
        onMutated={loadStats}
      />
    </ThemedView>
  );
}
