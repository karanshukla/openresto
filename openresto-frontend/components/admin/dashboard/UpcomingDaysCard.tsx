import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import type { UpcomingDayDto } from "@/api/admin";
import { useAppTheme } from "@/hooks/use-app-theme";
import { fmtDateString } from "@/utils/formatters";
import { styles } from "./UpcomingDaysCard.styles";

/** Bookings and guests on each of the days after today, across every location. */
export function UpcomingDaysCard({
  days,
  onSelect,
}: {
  days: UpcomingDayDto[];
  onSelect: (date: string) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  if (days.length === 0) return null;

  const summaryOf = ({ bookings, guests }: UpcomingDayDto) =>
    bookings === 0
      ? t("admin.dashboard.upcoming.none")
      : t("admin.dashboard.upcoming.summary", {
          bookings: t("admin.dashboard.upcoming.bookings", { count: bookings }),
          guests: t("booking.form.partySize", { count: guests }),
        });

  return (
    <View
      testID="upcoming-days-card"
      style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
    >
      <ThemedText style={styles.title}>
        {t("admin.dashboard.upcoming.title", { days: days.length })}
      </ThemedText>
      {days.map((day) => {
        const label = fmtDateString(day.date);
        const summary = summaryOf(day);
        return (
          <Pressable
            key={day.date}
            onPress={() => onSelect(day.date)}
            accessibilityRole="link"
            accessibilityLabel={t("admin.dashboard.upcoming.dayLabel", { day: label, summary })}
            style={(state) => [
              styles.day,
              { borderTopColor: colors.border },
              Boolean("hovered" in state && state.hovered) && {
                backgroundColor: `${colors.muted}08`,
              },
            ]}
          >
            <ThemedText style={styles.date}>{label}</ThemedText>
            <ThemedText style={[styles.summary, { color: colors.muted }]}>{summary}</ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}
