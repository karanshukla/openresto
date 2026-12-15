import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Input from "@/components/common/Input";
import Select from "@/components/common/Select";
import { Icon } from "@/components/common/Icon";
import { AnimatedAccordion } from "@/components/common/AnimatedAccordion";
import { usePersistedState } from "@/hooks/use-persisted-state";
import type { BookingRefFormat, TurnTimeDto } from "@/api/restaurants";
import { AccordionCardHeader } from "./AccordionCardHeader";
import { TurnTimesField } from "./TurnTimesField";
import {
  DURATION_OPTIONS,
  GUESTS_CHOOSE_SECTION,
  GUESTS_CHOOSE_TABLE,
  OVERSIZE_OFF,
  SLOT_INTERVAL_OPTIONS,
  TIMEZONE_OPTIONS,
  formatDurationLabel,
  getBookingRefFormatOptions,
  getGuestsChooseOptions,
  getOversizeOptions,
} from "./restaurantInfoHelpers";
import { styles as sharedStyles } from "./settings.styles";
import { styles } from "./RestaurantInfoForm.styles";

/**
 * What changing a location's timezone does to the bookings it already holds.
 *
 * Every sitting is stored in UTC, so the booking does not move: the guest is still expected at
 * the same real moment. What moves is the wall-clock time that moment reads as, which is the
 * time the confirmation email told them. Nothing re-sends, and the schedule-conflict read does
 * not catch it either, because the sitting usually still lands inside the new local window.
 *
 * Deliberately a warning and not a gate or a rebase. Silently rewriting confirmed bookings as a
 * side effect of a settings edit is the failure mode this whole area exists to avoid.
 *
 * @see [RestaurantInfoForm.test.tsx](../../../tests/components/admin/settings/RestaurantInfoForm.test.tsx)
 * — pins that it stays out of the way until the location actually holds bookings.
 */
function TimezoneRebaseWarning({
  upcomingBookingsCount,
  warningColor,
}: {
  upcomingBookingsCount: number;
  warningColor: string;
}) {
  const { t } = useTranslation();
  if (upcomingBookingsCount <= 0) return null;

  return (
    <View testID="timezone-rebase-warning" style={styles.fieldWarning}>
      <Icon name="alert-circle-outline" size="sm" color={warningColor} />
      <ThemedText style={[styles.fieldHint, styles.fieldWarningText, { color: warningColor }]}>
        {t("admin.settings.restaurantInfo.timezoneRebaseWarning", {
          bookings: t("admin.settings.restaurantInfo.upcomingBookingsCount", {
            count: upcomingBookingsCount,
          }),
        })}
      </ThemedText>
    </View>
  );
}

export function BookingSettingsSection({
  timezone,
  onChangeTimezone,
  upcomingBookingsCount,
  defaultBookingDurationMinutes,
  onChangeDuration,
  bookingSlotIntervalMinutes,
  onChangeSlotInterval,
  turnTimes,
  onChangeTurnTimes,
  maxDaysAheadText,
  onChangeMaxDaysAhead,
  minNoticeText,
  onChangeMinNotice,
  minPartyText,
  onChangeMinParty,
  maxPartyText,
  onChangeMaxParty,
  maxCoversText,
  onChangeMaxCovers,
  maxTableOversizeSeats,
  onChangeMaxTableOversizeSeats,
  guestsChooseTable,
  onChangeGuestsChooseTable,
  bookingRefFormat,
  onChangeBookingRefFormat,
  cardBg,
  borderColor,
  primaryColor,
  mutedColor,
  warningColor,
}: {
  timezone: string;
  onChangeTimezone: (value: string) => void;
  upcomingBookingsCount: number;
  defaultBookingDurationMinutes: number;
  onChangeDuration: (value: number) => void;
  bookingSlotIntervalMinutes: number;
  onChangeSlotInterval: (value: number) => void;
  turnTimes: TurnTimeDto[];
  onChangeTurnTimes: (value: TurnTimeDto[]) => void;
  maxDaysAheadText: string;
  onChangeMaxDaysAhead: (value: string) => void;
  minNoticeText: string;
  onChangeMinNotice: (value: string) => void;
  minPartyText: string;
  onChangeMinParty: (value: string) => void;
  maxPartyText: string;
  onChangeMaxParty: (value: string) => void;
  maxCoversText: string;
  onChangeMaxCovers: (value: string) => void;
  maxTableOversizeSeats: number | null;
  onChangeMaxTableOversizeSeats: (value: number | null) => void;
  guestsChooseTable: boolean;
  onChangeGuestsChooseTable: (value: boolean) => void;
  bookingRefFormat: BookingRefFormat;
  onChangeBookingRefFormat: (value: BookingRefFormat) => void;
  cardBg: string;
  borderColor: string;
  primaryColor: string;
  mutedColor: string;
  warningColor: string;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = usePersistedState("locations:booking:expanded", true);

  const subtitle = t("admin.settings.restaurantInfo.bookingSubtitle", {
    timezone: timezone.replace(/_/g, " "),
    duration: formatDurationLabel(defaultBookingDurationMinutes),
  });

  return (
    <View style={[sharedStyles.secCard, { backgroundColor: cardBg, borderColor }]}>
      <AccordionCardHeader
        icon="options-outline"
        title={t("admin.settings.restaurantInfo.bookingSettingsTitle")}
        subtitle={subtitle}
        expanded={expanded}
        onToggle={() => setExpanded((v) => !v)}
        primaryColor={primaryColor}
        mutedColor={mutedColor}
      />
      <AnimatedAccordion expanded={expanded}>
        <View style={[sharedStyles.secForm, { borderTopColor: borderColor }]}>
          <View style={styles.fieldGroup}>
            <ThemedText style={styles.fieldGroupTitle}>
              {t("admin.settings.restaurantInfo.timingGroupTitle")}
            </ThemedText>
            <View style={styles.fieldGrid}>
              <View style={styles.gridField}>
                <ThemedText style={[sharedStyles.fieldLabel, { color: mutedColor }]}>
                  {t("admin.settings.restaurantInfo.timezoneLabel")}
                </ThemedText>
                <Select
                  accessibilityLabel={t("admin.settings.restaurantInfo.timezoneLabel")}
                  options={TIMEZONE_OPTIONS}
                  selectedValue={timezone}
                  onSelect={(value) => onChangeTimezone(String(value))}
                />
                <ThemedText style={[styles.fieldHint, { color: mutedColor }]}>
                  {t("admin.settings.restaurantInfo.timezoneHint")}
                </ThemedText>
                <TimezoneRebaseWarning
                  upcomingBookingsCount={upcomingBookingsCount}
                  warningColor={warningColor}
                />
              </View>
              <View style={styles.gridField}>
                <ThemedText style={[sharedStyles.fieldLabel, { color: mutedColor }]}>
                  {t("admin.settings.restaurantInfo.durationLabel")}
                </ThemedText>
                <Select
                  accessibilityLabel={t("admin.settings.restaurantInfo.durationLabel")}
                  options={DURATION_OPTIONS}
                  selectedValue={defaultBookingDurationMinutes}
                  onSelect={(value) => onChangeDuration(Number(value))}
                />
                <ThemedText style={[styles.fieldHint, { color: mutedColor }]}>
                  {t("admin.settings.restaurantInfo.durationHint")}
                </ThemedText>
              </View>
              <View style={styles.gridField}>
                <ThemedText style={[sharedStyles.fieldLabel, { color: mutedColor }]}>
                  {t("admin.settings.restaurantInfo.slotIntervalLabel")}
                </ThemedText>
                <Select
                  accessibilityLabel={t("admin.settings.restaurantInfo.slotIntervalLabel")}
                  options={SLOT_INTERVAL_OPTIONS}
                  selectedValue={bookingSlotIntervalMinutes}
                  onSelect={(value) => onChangeSlotInterval(Number(value))}
                />
                <ThemedText style={[styles.fieldHint, { color: mutedColor }]}>
                  {t("admin.settings.restaurantInfo.slotIntervalHint")}
                </ThemedText>
              </View>
            </View>
            <TurnTimesField
              rules={turnTimes}
              onChange={onChangeTurnTimes}
              defaultMinutes={defaultBookingDurationMinutes}
              durationOptions={DURATION_OPTIONS}
              mutedColor={mutedColor}
            />
          </View>

          <View
            style={[styles.fieldGroup, styles.fieldGroupDivided, { borderTopColor: borderColor }]}
          >
            <View style={styles.fieldGroupHeader}>
              <ThemedText style={styles.fieldGroupTitle}>
                {t("admin.settings.restaurantInfo.onlineGroupTitle")}
              </ThemedText>
              <ThemedText style={[styles.fieldHint, { color: mutedColor }]}>
                {t("admin.settings.restaurantInfo.onlineGroupHint")}
              </ThemedText>
            </View>
            <View style={styles.fieldGrid}>
              <View style={styles.gridField}>
                <ThemedText style={[sharedStyles.fieldLabel, { color: mutedColor }]}>
                  {t("admin.settings.restaurantInfo.horizonLabel")}
                </ThemedText>
                <Input
                  testID="max-days-ahead-input"
                  accessibilityLabel={t("admin.settings.restaurantInfo.horizonLabel")}
                  value={maxDaysAheadText}
                  onChangeText={onChangeMaxDaysAhead}
                  keyboardType="number-pad"
                  placeholder={t("admin.settings.restaurantInfo.horizonPlaceholder")}
                />
                <ThemedText style={[styles.fieldHint, { color: mutedColor }]}>
                  {t("admin.settings.restaurantInfo.horizonHint")}
                </ThemedText>
              </View>
              <View style={styles.gridField}>
                <ThemedText style={[sharedStyles.fieldLabel, { color: mutedColor }]}>
                  {t("admin.settings.restaurantInfo.noticeLabel")}
                </ThemedText>
                <Input
                  testID="min-notice-input"
                  accessibilityLabel={t("admin.settings.restaurantInfo.noticeLabel")}
                  value={minNoticeText}
                  onChangeText={onChangeMinNotice}
                  keyboardType="number-pad"
                  placeholder={t("admin.settings.restaurantInfo.noticePlaceholder")}
                />
                <ThemedText style={[styles.fieldHint, { color: mutedColor }]}>
                  {t("admin.settings.restaurantInfo.noticeHint")}
                </ThemedText>
              </View>
              <View style={styles.gridField}>
                <ThemedText style={[sharedStyles.fieldLabel, { color: mutedColor }]}>
                  {t("admin.settings.restaurantInfo.onlinePartyLabel")}
                </ThemedText>
                <View style={styles.limitPair}>
                  <View style={styles.limitPairInput}>
                    <Input
                      testID="min-party-input"
                      accessibilityLabel={t("admin.settings.restaurantInfo.onlinePartyMinLabel")}
                      value={minPartyText}
                      onChangeText={onChangeMinParty}
                      keyboardType="number-pad"
                      placeholder={t("admin.settings.restaurantInfo.onlinePartyMinPlaceholder")}
                    />
                  </View>
                  <ThemedText style={{ color: mutedColor }}>–</ThemedText>
                  <View style={styles.limitPairInput}>
                    <Input
                      testID="max-party-input"
                      accessibilityLabel={t("admin.settings.restaurantInfo.onlinePartyMaxLabel")}
                      value={maxPartyText}
                      onChangeText={onChangeMaxParty}
                      keyboardType="number-pad"
                      placeholder={t("admin.settings.restaurantInfo.onlinePartyMaxPlaceholder")}
                    />
                  </View>
                </View>
                <ThemedText style={[styles.fieldHint, { color: mutedColor }]}>
                  {t("admin.settings.restaurantInfo.onlinePartyHint")}
                </ThemedText>
              </View>
              <View style={styles.gridField}>
                <ThemedText style={[sharedStyles.fieldLabel, { color: mutedColor }]}>
                  {t("admin.settings.restaurantInfo.maxCoversLabel")}
                </ThemedText>
                <Input
                  testID="max-covers-input"
                  accessibilityLabel={t("admin.settings.restaurantInfo.maxCoversLabel")}
                  value={maxCoversText}
                  onChangeText={onChangeMaxCovers}
                  keyboardType="number-pad"
                  placeholder={t("admin.settings.restaurantInfo.maxCoversPlaceholder")}
                />
                <ThemedText style={[styles.fieldHint, { color: mutedColor }]}>
                  {t("admin.settings.restaurantInfo.maxCoversHint", {
                    minutes: bookingSlotIntervalMinutes,
                  })}
                </ThemedText>
              </View>
            </View>
          </View>

          <View
            style={[styles.fieldGroup, styles.fieldGroupDivided, { borderTopColor: borderColor }]}
          >
            <ThemedText style={styles.fieldGroupTitle}>
              {t("admin.settings.restaurantInfo.tablesGroupTitle")}
            </ThemedText>
            <View style={styles.fieldGrid}>
              <View style={styles.gridField}>
                <ThemedText style={[sharedStyles.fieldLabel, { color: mutedColor }]}>
                  {t("admin.settings.restaurantInfo.oversizeLabel")}
                </ThemedText>
                <Select
                  accessibilityLabel={t("admin.settings.restaurantInfo.oversizeLabel")}
                  options={getOversizeOptions(t)}
                  selectedValue={maxTableOversizeSeats ?? OVERSIZE_OFF}
                  onSelect={(value) =>
                    onChangeMaxTableOversizeSeats(value === OVERSIZE_OFF ? null : Number(value))
                  }
                />
                <ThemedText style={[styles.fieldHint, { color: mutedColor }]}>
                  {t("admin.settings.restaurantInfo.oversizeHint")}
                </ThemedText>
              </View>
              <View style={styles.gridField}>
                <ThemedText style={[sharedStyles.fieldLabel, { color: mutedColor }]}>
                  {t("admin.settings.restaurantInfo.guestsChooseLabel")}
                </ThemedText>
                <Select
                  accessibilityLabel={t("admin.settings.restaurantInfo.guestsChooseLabel")}
                  options={getGuestsChooseOptions(t)}
                  selectedValue={guestsChooseTable ? GUESTS_CHOOSE_TABLE : GUESTS_CHOOSE_SECTION}
                  onSelect={(value) => onChangeGuestsChooseTable(value === GUESTS_CHOOSE_TABLE)}
                />
                <ThemedText style={[styles.fieldHint, { color: mutedColor }]}>
                  {t("admin.settings.restaurantInfo.guestsChooseHint")}
                </ThemedText>
              </View>
              <View style={styles.gridField}>
                <ThemedText style={[sharedStyles.fieldLabel, { color: mutedColor }]}>
                  {t("admin.settings.restaurantInfo.refFormatLabel")}
                </ThemedText>
                <Select
                  accessibilityLabel={t("admin.settings.restaurantInfo.refFormatLabel")}
                  options={getBookingRefFormatOptions(t)}
                  selectedValue={bookingRefFormat}
                  onSelect={(value) => onChangeBookingRefFormat(value as BookingRefFormat)}
                />
                <ThemedText style={[styles.fieldHint, { color: mutedColor }]}>
                  {t("admin.settings.restaurantInfo.refFormatHint")}
                </ThemedText>
              </View>
            </View>
          </View>
        </View>
      </AnimatedAccordion>
    </View>
  );
}
