import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import { IconButton } from "@/components/common/IconButton";
import Input from "@/components/common/Input";
import { RowTextButton } from "@/components/common/RowTextButton";
import TimePicker from "@/components/common/TimePicker";
import { LastBookingPicker } from "./LastBookingPicker";
import {
  MAX_PERIODS_PER_DAY,
  MAX_PERIOD_NAME_LENGTH,
  nextPeriod,
  type PeriodState,
} from "./servicePeriodHelpers";
import { styles } from "./ServicePeriodsEditor.styles";

/**
 * The named services of one day, or of every day in uniform mode: a row each, with its own hours
 * and last booking time. The last row can't be removed; joining the day back into one window is
 * the caller's button.
 *
 * @see [ServicePeriodsEditor.test.tsx](../../../tests/components/admin/settings/ServicePeriodsEditor.test.tsx)
 * — pins renaming, adding up to the limit, and that the last period stays.
 */
export function ServicePeriodsEditor({
  periods,
  onChange,
  mutedColor,
  primaryColor,
}: {
  periods: PeriodState[];
  onChange: (next: PeriodState[]) => void;
  mutedColor: string;
  primaryColor: string;
}) {
  const { t } = useTranslation();
  const patch = (index: number, change: Partial<PeriodState>) =>
    onChange(periods.map((p, i) => (i === index ? { ...p, ...change } : p)));

  return (
    <View style={styles.list}>
      {periods.map((period, index) => (
        <View key={index} style={styles.row} testID={`service-period-${index}`}>
          <View style={styles.nameField}>
            <Input
              value={period.name}
              onChangeText={(name) => patch(index, { name })}
              maxLength={MAX_PERIOD_NAME_LENGTH}
              accessibilityLabel={t("admin.settings.openingHours.periodNameLabel")}
            />
          </View>
          <View style={styles.times}>
            <View style={styles.timeField}>
              <TimePicker
                selectedTime={period.open}
                onSelect={(open) => patch(index, { open })}
                minTime="00:00"
                maxTime="23:45"
              />
            </View>
            <ThemedText style={[styles.separator, { color: mutedColor }]}>–</ThemedText>
            <View style={styles.timeField}>
              <TimePicker
                selectedTime={period.close}
                onSelect={(close) => patch(index, { close })}
                minTime="00:00"
                maxTime="23:45"
              />
            </View>
          </View>
          <View style={styles.times}>
            <ThemedText style={[styles.lastBookingLabel, { color: mutedColor }]}>
              {t("admin.settings.openingHours.lastBookingShortLabel")}
            </ThemedText>
            <View style={styles.timeField}>
              <LastBookingPicker
                open={period.open}
                close={period.close}
                value={period.lastBooking}
                onChange={(lastBooking) => patch(index, { lastBooking })}
                accessibilityLabel={t("admin.settings.openingHours.lastBookingDayLabel", {
                  day: period.name,
                })}
              />
            </View>
            {periods.length > 1 && (
              <IconButton
                name="close"
                size="sm"
                color={mutedColor}
                onPress={() => onChange(periods.filter((_, i) => i !== index))}
                accessibilityLabel={t("admin.settings.openingHours.removePeriodLabel", {
                  name: period.name,
                })}
              />
            )}
          </View>
        </View>
      ))}
      {periods.length < MAX_PERIODS_PER_DAY && (
        <RowTextButton
          label={t("admin.settings.openingHours.addPeriod")}
          icon="add"
          color={primaryColor}
          onPress={() =>
            onChange([
              ...periods,
              nextPeriod(periods, t("admin.settings.openingHours.newPeriodName")),
            ])
          }
          style={styles.addButton}
        />
      )}
    </View>
  );
}
