import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import Button from "@/components/common/Button";
import DatePicker from "@/components/common/DatePicker";
import { Icon } from "@/components/common/Icon";
import { ADMIN_MAX_DAYS_AHEAD } from "@/utils/datePickerWindow";
import { isoDate } from "@/utils/formatters";
import { styles } from "./bookings.styles";

/**
 * Day navigation for the views drawn from the grid fetch. Shared rather than duplicated because the
 * timetable and the service view move through the same `gridDate`, and a second copy would let the
 * two drift apart on a screen where they are one toggle away from each other.
 *
 * @see [GridDateBar.test.tsx](../../../tests/components/admin/bookings/GridDateBar.test.tsx) — pins
 * the ±1 day chevrons, the calendar jump picker, and the Today button visibility.
 */
export function GridDateBar({
  date,
  onChangeDay,
  onSelectDate,
  onResetToToday,
  borderColor,
  primaryColor,
}: {
  date: Date;
  onChangeDay: (delta: number) => void;
  onSelectDate: (yyyyMmDd: string) => void;
  onResetToToday: () => void;
  borderColor: string;
  primaryColor: string;
}) {
  const { t } = useTranslation();
  const isToday = date.toDateString() === new Date().toDateString();

  return (
    <View style={[styles.gridDateBar, { borderBottomColor: borderColor }]}>
      <Pressable
        testID="grid-nav-prev"
        style={styles.gridNavBtn}
        onPress={() => onChangeDay(-1)}
        accessibilityRole="button"
        accessibilityLabel={t("admin.bookings.timetable.previousDay")}
      >
        <Icon name="chevron-back" size="lg" color={primaryColor} />
      </Pressable>
      <View style={styles.gridDateControls}>
        <View style={styles.gridDatePicker}>
          <DatePicker
            icon="calendar-outline"
            selectedDate={isoDate(date)}
            onSelect={onSelectDate}
            allowPast
            maxDaysAhead={ADMIN_MAX_DAYS_AHEAD}
          />
        </View>
        {!isToday && (
          <Button
            size="sm"
            variant="secondary"
            onPress={onResetToToday}
            accessibilityLabel={t("admin.bookings.timetable.jumpToToday")}
            testID="grid-nav-today"
          >
            {t("admin.bookings.timetable.today")}
          </Button>
        )}
      </View>
      <Pressable
        testID="grid-nav-next"
        style={styles.gridNavBtn}
        onPress={() => onChangeDay(1)}
        accessibilityRole="button"
        accessibilityLabel={t("admin.bookings.timetable.nextDay")}
      >
        <Icon name="chevron-forward" size="lg" color={primaryColor} />
      </Pressable>
    </View>
  );
}
