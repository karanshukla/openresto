import { View, Pressable } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import TimePicker from "@/components/common/TimePicker";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { AnimatedAccordion } from "@/components/common/AnimatedAccordion";
import { getDayLabels, getDayShort, modeButton } from "./sectionHelpers";
import { styles as settingsStyles } from "./settings.styles";
import { AccordionCardHeader } from "./AccordionCardHeader";
import { styles } from "./OpeningHoursSection.styles";
import { Icon } from "@/components/common/Icon";
import { RowTextButton } from "@/components/common/RowTextButton";
import { LastBookingPicker } from "./LastBookingPicker";
import { ServicePeriodsEditor } from "./ServicePeriodsEditor";
import { hoursSpanning, splitIntoPeriods, type DayHoursState } from "./servicePeriodHelpers";

type WeekHours = Record<number, DayHoursState>;

export interface OpeningHoursSectionProps {
  customHours: boolean;
  /** The hours of every day in uniform mode. */
  uniformHours: DayHoursState;
  weekHours: WeekHours;
  openDays: number[];
  /** Shown when any active day's close ≤ open (overnight). */
  anyOvernight: boolean;
  // Callbacks — the parent (RestaurantInfoForm) owns the state.
  onSetCustomHours: (v: boolean) => void;
  onSetUniformHours: (patch: Partial<DayHoursState>) => void;
  onSetDayHours: (day: number, patch: Partial<DayHoursState>) => void;
  onCopyHoursToAllDays: (day: number) => void;
  onToggleDay: (day: number) => void;
  // Theme values (presentational).
  borderColor: string;
  mutedColor: string;
  primaryColor: string;
  cardBg: string;
  textColor: string;
  isDark: boolean;
}

/**
 * The "Opening hours" section of RestaurantInfoForm — uniform (same every day) vs custom
 * per-day hours, plus the open-days toggle grid. Presentational: receives all state + setters
 * as props, owns no data fetching. Extracted during Bundle 9B-1 decomposition.
 */
export function OpeningHoursSection({
  customHours,
  uniformHours,
  weekHours,
  openDays,
  anyOvernight,
  onSetCustomHours,
  onSetUniformHours,
  onSetDayHours,
  onCopyHoursToAllDays,
  onToggleDay,
  borderColor,
  mutedColor,
  primaryColor,
  cardBg,
  textColor,
  isDark,
}: OpeningHoursSectionProps) {
  const { t } = useTranslation();
  const modeTheme = { borderColor, mutedColor, textColor, isDark };
  const [expanded, setExpanded] = usePersistedState("locations:hours:expanded", true);
  const dayLabels = getDayLabels(t);
  const dayShort = getDayShort(t);
  const modeUniformLabel = t("admin.settings.openingHours.modeUniform");
  const modeCustomLabel = t("admin.settings.openingHours.modeCustom");

  const splitButton = (
    hours: DayHoursState,
    onSet: (patch: Partial<DayHoursState>) => void,
    testID: string
  ) => (
    <RowTextButton
      testID={testID}
      label={
        hours.periods
          ? t("admin.settings.openingHours.joinPeriods")
          : t("admin.settings.openingHours.splitIntoPeriods")
      }
      color={primaryColor}
      onPress={() =>
        onSet(hours.periods ? { periods: null } : hoursSpanning(splitIntoPeriods(hours)))
      }
      style={styles.splitButton}
    />
  );

  const periodsEditor = (hours: DayHoursState, onSet: (patch: Partial<DayHoursState>) => void) => (
    <ServicePeriodsEditor
      periods={hours.periods ?? []}
      onChange={(periods) => onSet(hoursSpanning(periods))}
      mutedColor={mutedColor}
      primaryColor={primaryColor}
    />
  );

  return (
    <View style={[settingsStyles.secCard, { backgroundColor: cardBg, borderColor }]}>
      <AccordionCardHeader
        icon="time-outline"
        title={t("admin.settings.openingHours.title")}
        subtitle={t("admin.settings.openingHours.subtitle", {
          count: openDays.length,
          mode: customHours ? modeCustomLabel : modeUniformLabel,
        })}
        expanded={expanded}
        onToggle={() => setExpanded((v) => !v)}
        primaryColor={primaryColor}
        mutedColor={mutedColor}
      />

      <AnimatedAccordion expanded={expanded}>
        <View style={[settingsStyles.secForm, { borderTopColor: borderColor }]}>
          <View
            style={[
              settingsStyles.policyModeGroup,
              styles.modeGroupStandalone,
              { backgroundColor: isDark ? "#1b1d1f" : "#eef0f2" },
            ]}
          >
            {modeButton(
              modeUniformLabel,
              !customHours,
              () => onSetCustomHours(false),
              "hours-mode-uniform",
              modeTheme
            )}
            {modeButton(
              modeCustomLabel,
              customHours,
              () => onSetCustomHours(true),
              "hours-mode-custom",
              modeTheme
            )}
          </View>

          {!customHours ? (
            <>
              {uniformHours.periods ? (
                periodsEditor(uniformHours, onSetUniformHours)
              ) : (
                <View style={styles.uniformTimes}>
                  <View style={styles.uniformTimeField}>
                    <ThemedText style={[settingsStyles.fieldLabel, { color: mutedColor }]}>
                      {t("admin.settings.openingHours.opensLabel")}
                    </ThemedText>
                    <TimePicker
                      selectedTime={uniformHours.open}
                      onSelect={(open) => onSetUniformHours({ open })}
                      minTime="00:00"
                      maxTime="23:45"
                    />
                  </View>
                  <View style={styles.uniformTimeField}>
                    <ThemedText style={[settingsStyles.fieldLabel, { color: mutedColor }]}>
                      {t("admin.settings.openingHours.closesLabel")}
                    </ThemedText>
                    <TimePicker
                      selectedTime={uniformHours.close}
                      onSelect={(close) => onSetUniformHours({ close })}
                      minTime="00:00"
                      maxTime="23:45"
                    />
                  </View>
                  <View style={styles.uniformTimeField}>
                    <ThemedText style={[settingsStyles.fieldLabel, { color: mutedColor }]}>
                      {t("admin.settings.openingHours.lastBookingLabel")}
                    </ThemedText>
                    <LastBookingPicker
                      open={uniformHours.open}
                      close={uniformHours.close}
                      value={uniformHours.lastBooking}
                      onChange={(lastBooking) => onSetUniformHours({ lastBooking })}
                      accessibilityLabel={t("admin.settings.openingHours.lastBookingLabel")}
                    />
                  </View>
                </View>
              )}
              <View style={styles.rowActions}>
                {splitButton(uniformHours, onSetUniformHours, "split-periods")}
              </View>
              <ThemedText style={[settingsStyles.policyHint, { color: mutedColor }]}>
                {t("admin.settings.openingHours.lastBookingHint")}
              </ThemedText>

              <View style={settingsStyles.policyField}>
                <ThemedText style={[settingsStyles.fieldLabel, { color: mutedColor }]}>
                  {t("admin.settings.openingHours.openDaysLabel")}
                </ThemedText>
                <View style={settingsStyles.dayGrid}>
                  {dayLabels.map((label, i) => {
                    const day = i + 1;
                    const active = openDays.includes(day);
                    return (
                      <Pressable
                        key={day}
                        onPress={() => onToggleDay(day)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        style={[
                          settingsStyles.dayBtn,
                          {
                            backgroundColor: active ? primaryColor : cardBg,
                            borderColor: active ? primaryColor : borderColor,
                          },
                        ]}
                      >
                        <ThemedText
                          style={[
                            settingsStyles.dayBtnLabel,
                            { color: active ? "#fff" : textColor },
                          ]}
                        >
                          {label}
                        </ThemedText>
                      </Pressable>
                    );
                  })}
                </View>
                <ThemedText style={[settingsStyles.policyHint, { color: mutedColor }]}>
                  {t("admin.settings.openingHours.tapDayHint")}
                </ThemedText>
              </View>
            </>
          ) : (
            <View style={styles.perDayList}>
              {dayShort.map((label, i) => {
                const day = i + 1;
                const active = openDays.includes(day);
                const hours = weekHours[day];
                const dayState = active
                  ? t("admin.settings.openingHours.dayStateOpen")
                  : t("admin.settings.openingHours.dayStateClosed");
                return (
                  <View key={day} style={[styles.perDayRow, !active && styles.perDayRowClosed]}>
                    <Pressable
                      onPress={() => onToggleDay(day)}
                      testID={`day-toggle-${day}`}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={t("admin.settings.openingHours.dayToggleLabel", {
                        day: dayLabels[i],
                        state: dayState,
                      })}
                      style={[
                        styles.dayChip,
                        {
                          backgroundColor: active ? primaryColor : cardBg,
                          borderColor: active ? primaryColor : borderColor,
                        },
                      ]}
                    >
                      <ThemedText
                        style={[styles.dayChipLabel, { color: active ? "#fff" : mutedColor }]}
                      >
                        {label}
                      </ThemedText>
                    </Pressable>

                    {active ? (
                      <>
                        {hours.periods ? (
                          <View style={styles.periodsCell}>
                            {periodsEditor(hours, (patch) => onSetDayHours(day, patch))}
                          </View>
                        ) : (
                          <>
                            <View style={styles.timeField}>
                              <TimePicker
                                selectedTime={hours.open}
                                onSelect={(t) => onSetDayHours(day, { open: t })}
                                minTime="00:00"
                                maxTime="23:45"
                              />
                            </View>
                            <ThemedText style={[styles.timeSeparator, { color: mutedColor }]}>
                              –
                            </ThemedText>
                            <View style={styles.timeField}>
                              <TimePicker
                                selectedTime={hours.close}
                                onSelect={(t) => onSetDayHours(day, { close: t })}
                                minTime="00:00"
                                maxTime="23:45"
                              />
                            </View>
                            <ThemedText style={[styles.lastBookingLabel, { color: mutedColor }]}>
                              {t("admin.settings.openingHours.lastBookingShortLabel")}
                            </ThemedText>
                            <View style={styles.timeField}>
                              <LastBookingPicker
                                open={hours.open}
                                close={hours.close}
                                value={hours.lastBooking}
                                onChange={(next) => onSetDayHours(day, { lastBooking: next })}
                                accessibilityLabel={t(
                                  "admin.settings.openingHours.lastBookingDayLabel",
                                  {
                                    day: dayLabels[i],
                                  }
                                )}
                              />
                            </View>
                          </>
                        )}
                        <View style={styles.rowActions}>
                          {splitButton(
                            hours,
                            (patch) => onSetDayHours(day, patch),
                            `split-periods-${day}`
                          )}
                          <Pressable
                            onPress={() => onCopyHoursToAllDays(day)}
                            testID={`copy-hours-${day}`}
                            accessibilityLabel={t("admin.settings.openingHours.copyHoursLabel", {
                              day: dayLabels[i],
                            })}
                            style={(state) => [
                              styles.copyBtn,
                              {
                                borderColor: (state as { hovered?: boolean }).hovered
                                  ? primaryColor
                                  : borderColor,
                                backgroundColor: cardBg,
                              },
                            ]}
                          >
                            <Icon name="copy-outline" size="sm" color={mutedColor} />
                          </Pressable>
                        </View>
                      </>
                    ) : (
                      <ThemedText style={[styles.closedLabel, { color: mutedColor }]}>
                        {t("admin.settings.openingHours.closedLabel")}
                      </ThemedText>
                    )}
                  </View>
                );
              })}
              <ThemedText style={[settingsStyles.policyHint, { color: mutedColor }]}>
                {t("admin.settings.openingHours.copyHint")}
              </ThemedText>
              <ThemedText style={[settingsStyles.policyHint, { color: mutedColor }]}>
                {t("admin.settings.openingHours.lastBookingHint")}
              </ThemedText>
            </View>
          )}

          {anyOvernight && (
            <View style={settingsStyles.policyNote}>
              <Icon name="moon-outline" size="xs" color={mutedColor} />
              <ThemedText style={[settingsStyles.policyHint, { color: mutedColor }]}>
                {t("admin.settings.openingHours.overnightHint")}
              </ThemedText>
            </View>
          )}
        </View>
      </AnimatedAccordion>
    </View>
  );
}
