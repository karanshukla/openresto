import { type TextStyle } from "react-native";
import { useTranslation } from "react-i18next";
import Select, { type SelectOption } from "@/components/common/Select";
import { useAppTheme } from "@/hooks/use-app-theme";
import { parseTimeMinutes } from "@/utils/clockTime";
import { bookingSlotToServiceDayMinutes } from "@/utils/openingHours";
import { generateTimeOptions } from "@/utils/timeOptions";

export { generateTimeOptions };

/**
 * Time-of-day picker: a `Select` over the slots between two bounds (15-minute steps by default,
 * or the location's configured booking interval on the guest booking form).
 *
 * It used to be two hand-rolled files — a centred `Modal` on native and a second, differently
 * styled one on web — each with its own trigger, its own option rows and the same wrong
 * `menu`/`menuitem` roles `Select` carried (issue #348). There was never anything time-specific
 * below the option list, so there is nothing left here but the options.
 *
 * @see [TimePicker.test.tsx](../../tests/components/TimePicker.test.tsx) — pins that the
 * bounds and interval reach the options, that overnight slots carry a moon icon, that slots
 * before `mutedBeforeMinutes` render muted and struck through, that slots before
 * `hideBeforeMinutes` are omitted, that times between two `windows` are not offered, and that a pick comes back as an "HH:mm" string.
 */
export default function TimePicker({
  selectedTime,
  onSelect,
  minTime = "09:00",
  maxTime = "22:00",
  windows,
  intervalMinutes = 15,
  mutedBeforeMinutes,
  hideBeforeMinutes,
}: {
  selectedTime?: string;
  onSelect: (time: string) => void;
  minTime?: string;
  maxTime?: string;
  /** The only ranges to offer, for a day with gaps in it. They sit between `minTime` and `maxTime`. */
  windows?: { min: string; max: string }[];
  intervalMinutes?: number;
  mutedBeforeMinutes?: number;
  hideBeforeMinutes?: number;
}) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const pastOptionStyle: TextStyle = {
    color: colors.muted,
    opacity: 0.7,
    textDecorationLine: "line-through",
  };
  const minMins = parseTimeMinutes(minTime);
  const maxMins = parseTimeMinutes(maxTime);
  const wrapsOvernight = !Number.isNaN(minMins) && !Number.isNaN(maxMins) && maxMins < minMins;

  const options: SelectOption[] = (windows ?? [{ min: minTime, max: maxTime }])
    .flatMap(({ min, max }) => generateTimeOptions(min, max, intervalMinutes))
    .filter(
      (opt) =>
        hideBeforeMinutes === undefined ||
        bookingSlotToServiceDayMinutes(opt.value, minTime) >= hideBeforeMinutes
    )
    .map((opt) => {
      const isAfterMidnight = wrapsOvernight && parseTimeMinutes(opt.value) < minMins;
      const isPast =
        mutedBeforeMinutes !== undefined &&
        bookingSlotToServiceDayMinutes(opt.value, minTime) < mutedBeforeMinutes;
      return {
        ...opt,
        ...(isAfterMidnight ? { icon: "moon-outline" as const } : {}),
        ...(isPast ? { labelStyle: pastOptionStyle } : {}),
      };
    });

  return (
    <Select
      options={options}
      selectedValue={selectedTime}
      onSelect={(value) => onSelect(String(value))}
      placeholder={t("common.timePicker.placeholder")}
      accessibilityLabel={t("common.timePicker.accessibilityLabel")}
    />
  );
}
