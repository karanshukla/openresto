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
import { Icon } from "@/components/common/Icon";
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
              : t("admin.dashboard.metrics.todayBookings.sub"),
          icon: "calendar-outline",
          accent: "#2563eb",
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
        {
          label: t("admin.dashboard.metrics.totalCovers.label"),
          value: fmtNumber(stats.totalCovers),
          sub: t("admin.dashboard.metrics.totalCovers.sub"),
          icon: "people-outline",
          accent: "#d97706",
        },
      ]
    : [];

  const quickActions = [
    {
      title: t("admin.bookings.newBooking"),
      icon: "person-add-outline" as const,
      onPress: () => router.push({ pathname: "/admin/bookings", params: { create: "1" } }),
      primary: true,
    },
    {
      title: t("admin.dashboard.quickActions.viewAllBookings"),
      icon: "list-outline" as const,
      route: "/admin/bookings" as const,
    },
    {
      title: t("admin.bookings.restaurantAction.title.pause"),
      icon: "pause-circle-outline" as const,
      onPress: () => {
        setActionType("pause");
        setActionModalVisible(true);
      },
    },
    {
      title: t("admin.bookings.restaurantAction.title.extend"),
      icon: "time-outline" as const,
      onPress: () => {
        setActionType("extend");
        setActionModalVisible(true);
      },
    },
    {
      title: t("admin.dashboard.quickActions.manageSettings"),
      icon: "settings-outline" as const,
      route: "/admin/settings/brand" as const,
    },
  ];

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

              <View style={[styles.actionsCol, isWide && styles.actionsColWide]}>
                {quickActions.map((action) => (
                  <Pressable
                    key={action.title}
                    onPress={() => (action.route ? router.push(action.route) : action.onPress?.())}
                    accessibilityRole={action.route ? "link" : "button"}
                    accessibilityLabel={action.title}
                    style={(state) => [
                      styles.actionCard,
                      { backgroundColor: colors.card, borderColor: colors.border },
                      action.primary && {
                        backgroundColor: primaryColor,
                        borderColor: primaryColor,
                      },
                      Boolean("hovered" in state && state.hovered) && {
                        opacity: 0.9,
                        transform: [{ scale: 0.98 }],
                      },
                    ]}
                  >
                    <Icon
                      name={action.icon}
                      size="xxl"
                      color={action.primary ? theme.colors.white : primaryColor}
                    />
                    <ThemedText
                      style={[styles.actionTitle, action.primary && { color: theme.colors.white }]}
                    >
                      {action.title}
                    </ThemedText>
                  </Pressable>
                ))}
              </View>
            </View>

            <CoverPacingCard pacing={stats?.pacing ?? []} />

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
