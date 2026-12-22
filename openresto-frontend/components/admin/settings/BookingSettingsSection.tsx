import { View } from "react-native";
import { useTranslation } from "react-i18next";
import Select from "@/components/common/Select";
import { useAppTheme } from "@/hooks/use-app-theme";
import type { BookingRefFormat, TurnTimeDto } from "@/api/restaurants";
import { GridField } from "./GridField";
import { SettingsCard } from "./SettingsCard";
import { TurnTimesField } from "./TurnTimesField";
import {
  DURATION_OPTIONS,
  SLOT_INTERVAL_OPTIONS,
  formatDurationLabel,
  getBookingRefFormatOptions,
} from "./restaurantInfoHelpers";
import { styles } from "./RestaurantInfoForm.styles";

/** What every new booking gets, whoever makes it: its length, its start times, its reference. */
export function BookingSettingsSection({
  defaultBookingDurationMinutes,
  onChangeDuration,
  bookingSlotIntervalMinutes,
  onChangeSlotInterval,
  turnTimes,
  onChangeTurnTimes,
  bookingRefFormat,
  onChangeBookingRefFormat,
}: {
  defaultBookingDurationMinutes: number;
  onChangeDuration: (value: number) => void;
  bookingSlotIntervalMinutes: number;
  onChangeSlotInterval: (value: number) => void;
  turnTimes: TurnTimeDto[];
  onChangeTurnTimes: (value: TurnTimeDto[]) => void;
  bookingRefFormat: BookingRefFormat;
  onChangeBookingRefFormat: (value: BookingRefFormat) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();

  return (
    <SettingsCard
      icon="options-outline"
      title={t("admin.settings.restaurantInfo.bookingSettingsTitle")}
      subtitle={t("admin.settings.restaurantInfo.bookingSubtitle", {
        duration: formatDurationLabel(defaultBookingDurationMinutes),
        interval: formatDurationLabel(bookingSlotIntervalMinutes),
      })}
      storageKey="locations:booking:expanded"
    >
      <View style={styles.fieldGrid}>
        <GridField
          label={t("admin.settings.restaurantInfo.durationLabel")}
          hint={t("admin.settings.restaurantInfo.durationHint")}
        >
          <Select
            accessibilityLabel={t("admin.settings.restaurantInfo.durationLabel")}
            options={DURATION_OPTIONS}
            selectedValue={defaultBookingDurationMinutes}
            onSelect={(value) => onChangeDuration(Number(value))}
          />
        </GridField>
        <GridField
          label={t("admin.settings.restaurantInfo.slotIntervalLabel")}
          hint={t("admin.settings.restaurantInfo.slotIntervalHint")}
        >
          <Select
            accessibilityLabel={t("admin.settings.restaurantInfo.slotIntervalLabel")}
            options={SLOT_INTERVAL_OPTIONS}
            selectedValue={bookingSlotIntervalMinutes}
            onSelect={(value) => onChangeSlotInterval(Number(value))}
          />
        </GridField>
        <GridField
          label={t("admin.settings.restaurantInfo.refFormatLabel")}
          hint={t("admin.settings.restaurantInfo.refFormatHint")}
        >
          <Select
            accessibilityLabel={t("admin.settings.restaurantInfo.refFormatLabel")}
            options={getBookingRefFormatOptions(t)}
            selectedValue={bookingRefFormat}
            onSelect={(value) => onChangeBookingRefFormat(value as BookingRefFormat)}
          />
        </GridField>
      </View>
      <View
        style={[styles.fieldGroup, styles.fieldGroupDivided, { borderTopColor: colors.border }]}
      >
        <TurnTimesField
          rules={turnTimes}
          onChange={onChangeTurnTimes}
          defaultMinutes={defaultBookingDurationMinutes}
          durationOptions={DURATION_OPTIONS}
          mutedColor={colors.muted}
        />
      </View>
    </SettingsCard>
  );
}
