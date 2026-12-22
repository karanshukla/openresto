import { View } from "react-native";
import { useTranslation } from "react-i18next";
import type { RestaurantDto } from "@/api/restaurants";
import type { TimeSlotDto } from "@/api/availability";
import { Icon } from "@/components/common/Icon";
import { ThemedText } from "@/components/themed-text";
import { minOnlinePartySize } from "@/utils/bookingLimits";
import { getPeriodsForDate } from "@/utils/openingHours";
import { getRestaurantDate } from "@/utils/restaurantTime";
import { walkInDaysLabel } from "@/utils/walkIn";
import PopularTimesPicker from "./PopularTimesPicker";
import WalkInNotice from "./WalkInNotice";
import { styles } from "./BookingForm.styles";

export function BookingTimesContent({
  restaurant,
  isClosedDay,
  partyBelowOnlineMin,
  isWalkInDay,
  date,
  time,
  timezone,
  availabilitySlots,
  minPickerTime,
  maxPickerTime,
  slotIntervalMinutes,
  hidePastBeforeMinutes,
  isDrawer,
  nextDayHint,
  errorColor,
  mutedColor,
  onSelectTime,
  onJoinWaitlist,
}: {
  restaurant: RestaurantDto;
  isClosedDay: boolean;
  partyBelowOnlineMin: boolean;
  isWalkInDay: boolean;
  date: string;
  time: string;
  timezone: string;
  availabilitySlots: TimeSlotDto[];
  minPickerTime: string;
  maxPickerTime: string;
  slotIntervalMinutes: number;
  hidePastBeforeMinutes?: number;
  isDrawer: boolean;
  nextDayHint?: string;
  errorColor: string;
  mutedColor: string;
  onSelectTime: (time: string) => void;
  onJoinWaitlist?: () => void;
}) {
  const { t } = useTranslation();

  if (isClosedDay) {
    return (
      <ThemedText style={[styles.closedDayNotice, { color: errorColor }]}>
        {t("booking.form.closedDayNotice")}
      </ThemedText>
    );
  }

  if (partyBelowOnlineMin) {
    return (
      <ThemedText
        style={[styles.closedDayNotice, { color: mutedColor }]}
        testID="party-below-min-notice"
      >
        {t("booking.form.partyBelowMinNotice", { min: minOnlinePartySize(restaurant) })}
      </ThemedText>
    );
  }

  if (isWalkInDay) {
    return (
      <WalkInNotice
        scope="day"
        daysLabel={walkInDaysLabel(restaurant) ?? undefined}
        onJoinWaitlist={date === getRestaurantDate(timezone) ? onJoinWaitlist : undefined}
      />
    );
  }

  const periods = getPeriodsForDate(restaurant, date).filter((p) => p.name);

  return (
    <>
      <PopularTimesPicker
        periods={periods}
        slots={availabilitySlots}
        selectedTime={time}
        onSelectTime={onSelectTime}
        selectedDate={date}
        timezone={timezone}
        minTime={minPickerTime}
        maxTime={maxPickerTime}
        intervalMinutes={slotIntervalMinutes}
        hideBeforeMinutes={hidePastBeforeMinutes}
        wrap={isDrawer}
      />
      {nextDayHint ? (
        <View style={styles.nextDayHintRow}>
          <Icon name="moon-outline" size="xs" color={mutedColor} />
          <ThemedText testID="next-day-hint" style={[styles.nextDayHint, { color: mutedColor }]}>
            {nextDayHint}
          </ThemedText>
        </View>
      ) : null}
    </>
  );
}
