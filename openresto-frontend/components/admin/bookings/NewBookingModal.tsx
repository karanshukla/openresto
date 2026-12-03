import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ViewInstance,
} from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Input from "@/components/common/Input";
import Select from "@/components/common/Select";
import DatePicker from "@/components/common/DatePicker";
import TimePicker from "@/components/common/TimePicker";
import { MINUTES_PER_DAY, MS_PER_DAY } from "@/utils/clockTime";
import {
  bookingTimePickerBounds,
  getHoursForDate,
  isWithinServiceWindow,
} from "@/utils/openingHours";
import { ServiceDateTime } from "@/utils/serviceDateTime";
import { fmtDateString, isoDate } from "@/utils/formatters";
import Button from "@/components/common/Button";
import ConfirmModal from "@/components/common/ConfirmModal";
import { fetchRestaurants, RestaurantDto, SectionDto } from "@/api/restaurants";
import { isValidEmail } from "@/utils/validation";
import { adminCreateBooking } from "@/api/admin";
import { useAppTheme } from "@/hooks/use-app-theme";
import { useDialogFocus } from "@/hooks/use-dialog-focus";
import { ADMIN_MAX_DAYS_AHEAD } from "@/utils/datePickerWindow";
import { styles } from "./NewBookingModal.styles";
import { Icon } from "@/components/common/Icon";

function todayDate() {
  return isoDate(new Date());
}

/** Rounds `date` up to the next 15-minute boundary, advancing the calendar day across midnight. */
function roundUpDateToQuarterHour(date: Date): Date {
  const next = new Date(date.getTime());
  const min = next.getMinutes();
  const nextMin = min < 15 ? 15 : min < 30 ? 30 : min < 45 ? 45 : 60;
  next.setMinutes(nextMin, 0, 0);
  return next;
}

/** Rounds `date` up to the next 15-minute boundary as "HH:mm". */
function roundUpToQuarterHour(date: Date): string {
  const next = roundUpDateToQuarterHour(date);
  return `${next.getHours().toString().padStart(2, "0")}:${next.getMinutes().toString().padStart(2, "0")}`;
}

/** Next bookable quarter-hour from `now` within `openTime`–`closeTime`, or one hour after opening. */
function nextSlotFrom(now: Date, openTime = "09:00", closeTime = "22:00"): string {
  const open = openTime || "09:00";
  const close = closeTime || "22:00";
  const candidate = roundUpToQuarterHour(now);
  if (!isWithinServiceWindow(open, close, candidate)) {
    const [openH] = open.split(":").map(Number);
    return `${((openH + 1) % 24).toString().padStart(2, "0")}:00`;
  }
  return candidate;
}

function pastTimeCutoffMinutes(serviceDate: string, now: Date): number | undefined {
  const [y, m, d] = serviceDate.split("-").map(Number);
  if (!y || !m || !d) return undefined;
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const serviceUtc = Date.UTC(y, m - 1, d);
  const dayDiff = Math.round((todayUtc - serviceUtc) / MS_PER_DAY);
  const cutoff = dayDiff * MINUTES_PER_DAY + now.getHours() * 60 + now.getMinutes();
  return cutoff > 0 ? cutoff : undefined;
}

function initialTimeForDate(
  restaurant: Partial<RestaurantDto>,
  targetDate: string,
  now = new Date()
): string {
  const hours = getHoursForDate(restaurant, targetDate);
  if (targetDate < isoDate(now)) return hours.open || "12:00";
  return nextSlotFrom(now, hours.open, hours.close);
}

interface NewBookingModalProps {
  visible: boolean;
  onClose: () => void;
  onCreated: (bookingId: number) => void;
  /**
   * Location to pre-select when the modal opens. Falls back to the first location when omitted or
   * absent from the fetched list.
   *
   * @see [NewBookingModal.test.tsx](../../../tests/components/admin/bookings/NewBookingModal.test.tsx)
   * — pins that a matching initialRestaurantId pre-selects that location, its hours, and its first
   * section/table, and falls back to the first location otherwise.
   */
  initialRestaurantId?: number | null;
  /**
   * Date (`YYYY-MM-DD`) to pre-select when the modal opens. Falls back to today when omitted.
   *
   * @see [NewBookingModal.test.tsx](../../../tests/components/admin/bookings/NewBookingModal.test.tsx)
   * — pins that a provided initialDate pre-selects that date and its opening hours, falls back to
   * today when omitted, and updates when reopened on a different day.
   */
  initialDate?: string | null;
}

export function NewBookingModal({
  visible,
  onClose,
  onCreated,
  initialRestaurantId,
  initialDate,
}: NewBookingModalProps) {
  const { t } = useTranslation();
  const { colors, primaryColor: PRIMARY } = useAppTheme();
  const dialogRef = useRef<ViewInstance>(null);
  useDialogFocus(visible, dialogRef);
  const borderColor = colors.border;
  const mutedColor = colors.muted;

  const [restaurants, setRestaurants] = useState<RestaurantDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [capacityWarning, setCapacityWarning] = useState<string | null>(null);

  const [restaurantId, setRestaurantId] = useState<number | undefined>();
  const [sectionId, setSectionId] = useState<number | undefined>();
  const [tableId, setTableId] = useState<number | undefined>();
  const [date, setDate] = useState(() => initialDate || todayDate());
  const [time, setTime] = useState(() => nextSlotFrom(new Date()));
  const [seats, setSeats] = useState(2);
  const [email, setEmail] = useState("");
  const [guestName, setGuestName] = useState("");

  const initialRestaurantIdRef = useRef(initialRestaurantId);
  useEffect(() => {
    initialRestaurantIdRef.current = initialRestaurantId;
  }, [initialRestaurantId]);

  const initialDateRef = useRef(initialDate);
  useEffect(() => {
    initialDateRef.current = initialDate;
  }, [initialDate]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    const targetDate = initialDateRef.current || todayDate();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDate(targetDate);
    setLoading(true);
    fetchRestaurants().then((data) => {
      if (cancelled) return;
      setRestaurants(data);
      if (data.length > 0) {
        const preferredId = initialRestaurantIdRef.current;
        const r =
          (preferredId != null ? data.find((x) => x.id === preferredId) : undefined) ?? data[0];
        setRestaurantId(r.id);
        const now = new Date();
        if (initialDateRef.current) {
          setTime(initialTimeForDate(r, targetDate, now));
        } else {
          const today = isoDate(now);
          const currentSlot = ServiceDateTime.fromDate(roundUpDateToQuarterHour(now), r);
          if (currentSlot.isNextDay) {
            setDate(currentSlot.serviceDate);
            setTime(currentSlot.time);
          } else {
            const todayHours = getHoursForDate(r, today);
            setDate(today);
            setTime(nextSlotFrom(now, todayHours.open, todayHours.close));
          }
        }
        const firstSection = r.sections[0];
        setSectionId(firstSection?.id);
        setTableId(firstSection?.tables[0]?.id);
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [visible]);

  useEffect(() => {
    if (!visible) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError(null);
      setCapacityWarning(null);
      setEmail("");
      setGuestName("");
      setSeats(2);
      setDate(todayDate());
    }
  }, [visible]);

  const selectedRestaurant = restaurants.find((r) => r.id === restaurantId);
  const sections: SectionDto[] = selectedRestaurant?.sections ?? [];
  const selectedSection = sections.find((s) => s.id === sectionId);
  const tables = selectedSection?.tables ?? [];

  const handleRestaurantChange = (id: string | number) => {
    setRestaurantId(id as number);
    const r = restaurants.find((x) => x.id === id);
    const sec = r?.sections[0];
    setSectionId(sec?.id);
    setTableId(sec?.tables[0]?.id);
  };

  const handleSectionChange = (id: string | number) => {
    setSectionId(id as number);
    const sec = sections.find((s) => s.id === id);
    setTableId(sec?.tables[0]?.id);
  };

  // Admins may back-date. A past date cannot reuse "next future slot" (that only
  // makes sense for today), so fall back to the restaurant's opening hour for the
  // chosen day. Today and future dates keep their existing time — no behaviour
  // change for the default (today) flow.
  const handleDateSelect = (newDate: string) => {
    setDate(newDate);
    if (newDate < todayDate()) {
      setTime(initialTimeForDate(selectedRestaurant ?? {}, newDate));
    }
  };

  const isValid =
    !!restaurantId && !!sectionId && !!tableId && isValidEmail(email) && !!date && !!time;

  const doSubmit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const slotDateTime = ServiceDateTime.fromService(date, time, selectedRestaurant ?? {});
      const result = await adminCreateBooking({
        restaurantId: restaurantId!,
        sectionId: sectionId!,
        tableId: tableId!,
        date: slotDateTime.toUtcIso(),
        customerEmail: email,
        customerName: guestName.trim() || undefined,
        seats,
      });
      if (result) {
        onCreated(result.id);
        onClose();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("admin.bookings.newBookingModal.createError")
      );
      setSubmitting(false);
    }
  };

  const handleSubmit = () => {
    if (!isValid) return;
    const table = tables.find((tbl) => tbl.id === tableId);
    if (table && seats > table.seats) {
      setCapacityWarning(
        t("admin.bookings.newBookingModal.overCapacityMessage", {
          tableSeats: table.seats,
          guests: t("booking.form.partySize", { count: seats }),
        })
      );
      return;
    }
    doSubmit();
  };

  const restaurantOptions = restaurants.map((r) => ({ label: r.name, value: r.id }));
  const sectionOptions = sections.map((s) => ({ label: s.name, value: s.id }));
  const tableOptions = tables.map((tbl) => ({
    label: t("admin.bookings.form.tableOptionLabel", {
      name: tbl.name ?? t("admin.bookings.form.tableFallbackName", { id: tbl.id }),
      seats: t("booking.form.seatsCount", { count: tbl.seats }),
    }),
    value: tbl.id,
  }));
  const seatOptions = [...Array(10).keys()].map((i) => ({
    label: t("booking.form.partySize", { count: i + 1 }),
    value: i + 1,
  }));
  const selectedDayHours = getHoursForDate(selectedRestaurant ?? {}, date);
  const timePickerBounds = bookingTimePickerBounds({
    ...selectedDayHours,
    lastBooking: null,
  });
  const mutedBeforeMinutes = pastTimeCutoffMinutes(date, new Date());
  const slotDateTime =
    date && time ? ServiceDateTime.fromService(date, time, selectedRestaurant ?? {}) : null;

  return (
    <>
      <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
        <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t("admin.bookings.newBookingModal.closeFormLabel")}
          />
          <View
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal
            accessibilityViewIsModal
            accessibilityLabel={t("admin.bookings.newBookingModal.dialogLabel")}
            style={[styles.sheet, { backgroundColor: colors.card, borderColor }]}
          >
            <View style={[styles.header, { borderBottomColor: borderColor }]}>
              <ThemedText style={styles.title} accessibilityRole="header">
                {t("admin.bookings.newBooking")}
              </ThemedText>
              <Pressable
                onPress={onClose}
                style={styles.closeBtn}
                accessibilityRole="button"
                accessibilityLabel={t("common.actions.close")}
                hitSlop={{ top: 11, bottom: 11, left: 11, right: 11 }}
              >
                <Icon name="close" size={22} color={mutedColor} />
              </Pressable>
            </View>

            {loading ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator
                  size="large"
                  color={PRIMARY}
                  accessibilityLabel={t("admin.bookings.newBookingModal.loadingForm")}
                />
              </View>
            ) : (
              <ScrollView
                style={styles.body}
                contentContainerStyle={styles.bodyContent}
                keyboardShouldPersistTaps="handled"
              >
                {error && (
                  <View style={styles.errorBanner}>
                    <ThemedText style={styles.errorText}>{error}</ThemedText>
                  </View>
                )}

                <View style={styles.field}>
                  <ThemedText style={styles.label}>
                    {t("admin.bookings.form.restaurant")}
                  </ThemedText>
                  <Select
                    selectedValue={restaurantId}
                    onSelect={handleRestaurantChange}
                    options={restaurantOptions}
                  />
                </View>

                <View style={styles.fieldRow}>
                  <View style={[styles.fieldHalf, styles.field]}>
                    <ThemedText style={styles.label}>{t("booking.form.sectionLabel")}</ThemedText>
                    <Select
                      selectedValue={sectionId}
                      onSelect={handleSectionChange}
                      options={sectionOptions}
                    />
                  </View>
                  <View style={[styles.fieldHalf, styles.field]}>
                    <ThemedText style={styles.label}>{t("booking.form.tableLabel")}</ThemedText>
                    <Select
                      selectedValue={tableId}
                      onSelect={(v) => setTableId(v as number)}
                      options={tableOptions}
                    />
                  </View>
                </View>

                <View style={styles.fieldRow}>
                  <View style={[styles.fieldHalf, styles.field]}>
                    <ThemedText style={styles.label}>{t("booking.form.dateLabel")}</ThemedText>
                    <DatePicker
                      selectedDate={date}
                      onSelect={handleDateSelect}
                      allowPast
                      maxDaysAhead={ADMIN_MAX_DAYS_AHEAD}
                    />
                  </View>
                  <View style={[styles.fieldHalf, styles.field]}>
                    <ThemedText style={styles.label}>{t("booking.form.timeLabel")}</ThemedText>
                    <TimePicker
                      selectedTime={time}
                      onSelect={setTime}
                      minTime={timePickerBounds.min}
                      maxTime={timePickerBounds.max}
                      mutedBeforeMinutes={mutedBeforeMinutes}
                    />
                  </View>
                </View>

                {slotDateTime?.isNextDay && (
                  <View style={styles.nextDayHintRow}>
                    <Icon name="moon-outline" size="xs" color={mutedColor} />
                    <ThemedText
                      testID="next-day-hint"
                      style={[styles.nextDayHint, { color: mutedColor }]}
                    >
                      {t("common.timePicker.nextDayHint", {
                        date: fmtDateString(slotDateTime.calendarDate),
                        time: slotDateTime.time,
                      })}
                    </ThemedText>
                  </View>
                )}

                <View style={styles.fieldRow}>
                  <View style={[styles.fieldHalf, styles.field]}>
                    <ThemedText style={styles.label}>{t("booking.form.guestsLabel")}</ThemedText>
                    <Select
                      selectedValue={seats}
                      onSelect={(v) => setSeats(v as number)}
                      options={seatOptions}
                    />
                  </View>
                  <View style={styles.fieldHalf}>
                    <ThemedText style={styles.label}>
                      {t("admin.bookings.form.guestNameOptional")}
                    </ThemedText>
                    <Input
                      placeholder={t("admin.bookings.form.namePlaceholder")}
                      value={guestName}
                      onChangeText={setGuestName}
                      autoCapitalize="words"
                    />
                  </View>
                </View>

                <View style={styles.field}>
                  <ThemedText style={styles.label}>
                    {t("admin.bookings.form.guestEmail")}
                  </ThemedText>
                  <Input
                    placeholder={t("admin.bookings.form.emailPlaceholder")}
                    value={email}
                    onChangeText={setEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                </View>

                <Button
                  size="md"
                  fullWidth
                  style={styles.submitBtn}
                  onPress={handleSubmit}
                  disabled={!isValid || submitting}
                  loading={submitting}
                >
                  {submitting
                    ? t("admin.bookings.newBookingModal.creating")
                    : t("admin.bookings.newBookingModal.submit")}
                </Button>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      <ConfirmModal
        visible={!!capacityWarning}
        title={t("admin.bookings.newBookingModal.overCapacityTitle")}
        message={capacityWarning ?? ""}
        confirmLabel={t("admin.bookings.newBookingModal.bookAnyway")}
        cancelLabel={t("admin.bookings.goBack")}
        onConfirm={() => {
          setCapacityWarning(null);
          doSubmit();
        }}
        onCancel={() => setCapacityWarning(null)}
      />
    </>
  );
}
