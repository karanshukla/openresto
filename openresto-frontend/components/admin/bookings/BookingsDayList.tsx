import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import { StatusBadge } from "@/components/admin/bookings/StatusBadge";
import { describeBookingRow, rowA11yProps } from "@/components/admin/bookings/bookingRowProps";
import { useAppTheme } from "@/hooks/use-app-theme";
import type { BookingDetailDto } from "@/api/admin";
import { fmtTimeInZone } from "@/utils/formatters";
import { styles } from "./BookingsDayList.styles";

/** One location's day in time order: what a phone shows in place of the timetable. */
export function BookingsDayList({
  bookings,
  timezone,
  onOpenBooking,
}: {
  bookings: BookingDetailDto[];
  timezone: string;
  onOpenBooking: (id: number) => void;
}) {
  const { t } = useTranslation();
  const { colors, isDark } = useAppTheme();

  return bookings.map((b, index) => (
    <Pressable
      key={b.id}
      {...rowA11yProps(b.id, null, describeBookingRow(b, t))}
      onPress={() => onOpenBooking(b.id)}
      style={[styles.row, index > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}
    >
      <ThemedText style={styles.time}>{fmtTimeInZone(b.date, timezone)}</ThemedText>
      <View style={styles.info}>
        <ThemedText style={styles.guest} numberOfLines={1}>
          {b.customerName ?? b.customerEmail ?? t("admin.bookings.timetable.guestFallback")}
        </ThemedText>
        <ThemedText style={[styles.meta, { color: colors.muted }]} numberOfLines={1}>
          {t("booking.form.partySize", { count: b.seats })} · {b.tableName}
        </ThemedText>
      </View>
      <View>
        <StatusBadge booking={b} isDark={isDark} />
      </View>
    </Pressable>
  ));
}
