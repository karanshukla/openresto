import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import { Icon } from "@/components/common/Icon";
import { StatusBadge } from "@/components/admin/bookings/StatusBadge";
import type { BookingSummaryDto } from "@/api/admin";
import { theme, type ThemeColors } from "@/theme/theme";
import { fmtTime } from "@/utils/formatters";
import { styles } from "@/styles/admin/dashboard.styles";

export function RecentBookingItem({
  booking,
  colors,
  isDark,
  onPress,
}: {
  booking: BookingSummaryDto;
  colors: ThemeColors;
  isDark: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const now = new Date();
  const startTime = new Date(booking.date);
  const endTime = booking.endTime
    ? new Date(booking.endTime)
    : new Date(startTime.getTime() + 60 * 60 * 1000);

  const isCancelled = !!booking.isCancelled;
  const isActive = !isCancelled && now >= startTime && now <= endTime;

  const guest = {
    label:
      booking.customerName ?? booking.customerEmail ?? t("admin.bookings.timetable.guestFallback"),
    value: booking.customerName && booking.customerEmail ? booking.customerEmail : null,
  };

  const bubbleBg = isCancelled
    ? `${theme.colors.error}1a`
    : isActive
      ? `${colors.success}18`
      : `${colors.muted}14`;

  const bubbleTextColor = isCancelled
    ? theme.colors.error
    : isActive
      ? colors.success
      : colors.muted;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t(
        isCancelled
          ? "admin.dashboard.recentBookings.itemLabelCancelled"
          : "admin.dashboard.recentBookings.itemLabel",
        {
          time: fmtTime(startTime),
          guest: guest.label,
          seats: t("booking.form.partySize", { count: booking.seats }),
          restaurant: booking.restaurantName,
        }
      )}
      style={(state) => [
        styles.bookingItem,
        { borderTopColor: colors.border },
        Boolean("hovered" in state && state.hovered) && { backgroundColor: `${colors.muted}08` },
        isActive && { backgroundColor: `${colors.success}05` },
      ]}
    >
      <View style={[styles.bookingTime, { backgroundColor: bubbleBg }]}>
        <ThemedText style={[styles.bookingTimeText, { color: bubbleTextColor }]}>
          {fmtTime(startTime)}
        </ThemedText>
      </View>
      <View style={styles.bookingInfo}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <ThemedText style={styles.bookingEmail} numberOfLines={1}>
            {guest.label}
          </ThemedText>
          {isCancelled ? (
            <View style={styles.cancelledBadge}>
              <ThemedText style={styles.cancelledBadgeText}>
                {t("admin.bookings.status.cancelled")}
              </ThemedText>
            </View>
          ) : (
            <StatusBadge booking={booking} isDark={isDark} />
          )}
        </View>
        {guest.value && (
          <ThemedText style={[styles.bookingMeta, { color: colors.muted }]} numberOfLines={1}>
            {guest.value}
          </ThemedText>
        )}
        <ThemedText style={[styles.bookingMeta, { color: colors.muted }]}>
          {t("admin.dashboard.recentBookings.meta", {
            seats: t("booking.form.partySize", { count: booking.seats }),
            restaurant: booking.restaurantName,
          })}
        </ThemedText>
      </View>
      <Icon name="chevron-forward" size="md" color={colors.muted} />
    </Pressable>
  );
}
