import { ActivityIndicator, Platform, View } from "react-native";
import { useTranslation } from "react-i18next";
import Input from "../common/Input";
import Select, { type SelectOption } from "../common/Select";
import Stepper from "../common/Stepper";
import DatePicker from "../common/DatePicker";
import TimePicker from "../common/TimePicker";
import { Icon } from "@/components/common/Icon";
import { ThemedText } from "../themed-text";
import { styles } from "./BookingForm.styles";

/**
 * The individual form controls of BookingForm, so the two layouts (inline page and drawer)
 * read as an arrangement of named fields rather than a wall of JSX. Each is presentational:
 * value in, change out.
 */

/** Mirror `BookingLimits` and `ContactLimits` on the server, which rejects anything longer. */
const MAX_NAME_LENGTH = 100;
const MAX_EMAIL_LENGTH = 254;
const MAX_REQUESTS_LENGTH = 500;

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <ThemedText style={styles.label}>{label}</ThemedText>
      {children}
    </View>
  );
}

/**
 * Party size: a dropdown on web, a stepper off it. A list of numbers in a sheet is how a form
 * control from a website reads on a phone, and a stepper driven by a mouse is worse than a
 * dropdown — so the control follows the pointer rather than one of them following the other.
 *
 * @see [BookingFormFields.test.tsx](../../tests/components/booking/BookingFormFields.test.tsx)
 * — pins the dropdown on web and the stepper off it, and the autofill hints below.
 */
export function GuestsField({
  label,
  seats,
  options,
  onChange,
}: {
  label: string;
  seats: number;
  options: SelectOption[];
  onChange: (seats: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <Field label={label}>
      {Platform.OS === "web" ? (
        <Select
          icon="people-outline"
          accessibilityLabel={t("booking.form.guestsSelectLabel")}
          selectedValue={seats}
          onSelect={(v) => onChange(v as number)}
          options={options}
        />
      ) : (
        <Stepper
          options={options}
          value={seats}
          onChange={(v) => onChange(v as number)}
          accessibilityLabel={t("booking.form.guestsSelectLabel")}
          decrementLabel={t("booking.form.fewerGuestsLabel")}
          incrementLabel={t("booking.form.moreGuestsLabel")}
        />
      )}
    </Field>
  );
}

export function DateField({
  date,
  openDays,
  walkInDays,
  closedDates,
  openDates,
  walkInDates,
  maxDaysAhead,
  onChange,
}: {
  date: string;
  /** ISO days the location is open. A closed day is not a candidate, so it is not listed. */
  openDays?: number[];
  /** Open days that take no online bookings. Listed but unpickable, so the reason is visible. */
  walkInDays?: number[];
  /** Date exceptions: shut on these, open on these despite the weekday, walk-in only on these. */
  closedDates?: string[];
  openDates?: string[];
  walkInDates?: string[];
  /** The location's booking horizon in days, when it sets one. */
  maxDaysAhead?: number;
  onChange: (date: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <Field label={t("booking.form.dateLabel")}>
      {/* Customer flow: future-dates-only is intentional. Do NOT pass allowPast
          here — only the admin New Booking modal opts in to back-dating (#160). */}
      <DatePicker
        selectedDate={date}
        onSelect={onChange}
        openDays={openDays}
        unavailableDays={walkInDays}
        closedDates={closedDates}
        openDates={openDates}
        unavailableDates={walkInDates}
        maxDaysAhead={maxDaysAhead}
        unavailableReason={t("booking.form.walkInsOnlyReason")}
      />
    </Field>
  );
}

export function TimeField({
  label,
  time,
  minTime,
  maxTime,
  hideBeforeMinutes,
  nextDayHint,
  mutedColor,
  onChange,
}: {
  label: string;
  time: string;
  minTime: string;
  maxTime: string;
  hideBeforeMinutes?: number;
  nextDayHint?: string;
  mutedColor?: string;
  onChange: (time: string) => void;
}) {
  return (
    <Field label={label}>
      <TimePicker
        selectedTime={time}
        onSelect={onChange}
        minTime={minTime}
        maxTime={maxTime}
        hideBeforeMinutes={hideBeforeMinutes}
      />
      {nextDayHint ? (
        <View style={styles.nextDayHintRow}>
          <Icon name="moon-outline" size="xs" color={mutedColor} />
          <ThemedText
            testID="next-day-hint"
            style={[styles.nextDayHint, mutedColor ? { color: mutedColor } : undefined]}
          >
            {nextDayHint}
          </ThemedText>
        </View>
      ) : null}
    </Field>
  );
}

export function SectionField({
  sectionId,
  options,
  onChange,
}: {
  sectionId: number;
  options: SelectOption[];
  onChange: (sectionId: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <Field label={t("booking.form.sectionLabel")}>
      <Select
        accessibilityLabel={t("booking.form.sectionLabel")}
        selectedValue={sectionId}
        onSelect={(val) => onChange(val as number)}
        options={options}
        placeholder={t("booking.form.selectSectionPlaceholder")}
      />
    </Field>
  );
}

export function TableField({
  canChooseTable,
  isAnySection,
  hasEligibleUnits,
  /** Set once a hold resolves to a concrete table, which sharpens the auto-assign copy. */
  resolvedTableId,
  options,
  selectedValue,
  seats,
  mutedColor,
  onChange,
}: {
  canChooseTable: boolean;
  isAnySection: boolean;
  hasEligibleUnits: boolean;
  resolvedTableId?: number | null;
  options: SelectOption[];
  selectedValue: number;
  seats: number;
  mutedColor: string;
  onChange: (value: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <Field label={t("booking.form.tableLabel")}>
      {!canChooseTable ? (
        <ThemedText style={[styles.autoAssignHint, { color: mutedColor }]}>
          {isAnySection && !resolvedTableId
            ? t("booking.form.autoAssignHintAllSections")
            : t("booking.form.autoAssignHint")}
        </ThemedText>
      ) : !hasEligibleUnits ? (
        <ThemedText style={[styles.noTables, { color: mutedColor }]}>
          {t("booking.form.noTablesAvailable", { count: seats })}
        </ThemedText>
      ) : (
        <Select
          accessibilityLabel={t("booking.form.tableLabel")}
          selectedValue={selectedValue}
          onSelect={(val) => onChange(val as number)}
          options={options}
          placeholder={t("booking.form.selectTablePlaceholder")}
        />
      )}
    </Field>
  );
}

export function NameField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <Field label={t("booking.form.fullNameLabel")}>
      <Input
        placeholder={t("booking.form.fullNamePlaceholder")}
        accessibilityLabel={t("booking.form.fullNameAccessibilityLabel")}
        value={value}
        onChangeText={onChange}
        maxLength={MAX_NAME_LENGTH}
        autoCapitalize="words"
        textContentType="name"
        autoComplete="name"
        returnKeyType="next"
        blurOnSubmit={false}
      />
    </Field>
  );
}

export function EmailField({
  label,
  value,
  onChange,
}: {
  label?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <Field label={label ?? t("booking.form.emailLabel")}>
      <Input
        placeholder={t("booking.form.emailPlaceholder")}
        accessibilityLabel={t("booking.form.emailAccessibilityLabel")}
        value={value}
        onChangeText={onChange}
        maxLength={MAX_EMAIL_LENGTH}
        keyboardType="email-address"
        autoCapitalize="none"
        textContentType="emailAddress"
        autoComplete="email"
        returnKeyType="next"
        blurOnSubmit={false}
      />
    </Field>
  );
}

export function RequestsField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <Field label={label}>
      <Input
        placeholder={t("booking.form.requestsPlaceholder")}
        accessibilityLabel={t("booking.form.requestsAccessibilityLabel")}
        value={value}
        onChangeText={onChange}
        maxLength={MAX_REQUESTS_LENGTH}
        multiline
        numberOfLines={3}
        style={styles.textarea}
      />
    </Field>
  );
}

/** Drawer-only group heading, with a spinner while the times underneath are refreshing. */
export function SectionHeading({
  label,
  busy = false,
  mutedColor,
  primaryColor,
}: {
  label: string;
  busy?: boolean;
  mutedColor: string;
  primaryColor: string;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.sectionHeadingRow}>
      <ThemedText style={[styles.sectionHeading, { color: mutedColor }]}>{label}</ThemedText>
      {busy && (
        <ActivityIndicator
          size="small"
          color={primaryColor}
          accessibilityLabel={t("booking.form.loadingTimesLabel")}
        />
      )}
    </View>
  );
}
