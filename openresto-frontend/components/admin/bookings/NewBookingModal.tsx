import { useRef } from "react";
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
import { fmtDateString } from "@/utils/formatters";
import Button from "@/components/common/Button";
import ConfirmModal from "@/components/common/ConfirmModal";
import { useAppTheme } from "@/hooks/use-app-theme";
import { useDialogFocus } from "@/hooks/use-dialog-focus";
import { ADMIN_MAX_DAYS_AHEAD } from "@/utils/datePickerWindow";
import { Icon } from "@/components/common/Icon";
import { useNewBookingForm } from "./useNewBookingForm";
import { styles } from "./NewBookingModal.styles";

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

  const form = useNewBookingForm({
    visible,
    initialRestaurantId,
    initialDate,
    onCreated,
    onClose,
  });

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

            {form.loading ? (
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
                {form.error && (
                  <View style={styles.errorBanner}>
                    <ThemedText style={styles.errorText}>{form.error}</ThemedText>
                  </View>
                )}

                <View style={styles.field}>
                  <ThemedText style={styles.label}>
                    {t("admin.bookings.form.restaurant")}
                  </ThemedText>
                  <Select
                    selectedValue={form.restaurantId}
                    onSelect={form.handleRestaurantChange}
                    options={form.restaurantOptions}
                  />
                </View>

                <View style={styles.fieldRow}>
                  <View style={[styles.fieldHalf, styles.field]}>
                    <ThemedText style={styles.label}>{t("booking.form.sectionLabel")}</ThemedText>
                    <Select
                      selectedValue={form.sectionId}
                      onSelect={form.handleSectionChange}
                      options={form.sectionOptions}
                    />
                  </View>
                  <View style={[styles.fieldHalf, styles.field]}>
                    <ThemedText style={styles.label}>{t("booking.form.tableLabel")}</ThemedText>
                    <Select
                      selectedValue={form.tableId}
                      onSelect={(v) => form.setTableId(v as number)}
                      options={form.tableOptions}
                    />
                  </View>
                </View>

                <View style={styles.fieldRow}>
                  <View style={[styles.fieldHalf, styles.field]}>
                    <ThemedText style={styles.label}>{t("booking.form.dateLabel")}</ThemedText>
                    <DatePicker
                      selectedDate={form.date}
                      onSelect={form.handleDateSelect}
                      allowPast
                      maxDaysAhead={ADMIN_MAX_DAYS_AHEAD}
                    />
                  </View>
                  <View style={[styles.fieldHalf, styles.field]}>
                    <ThemedText style={styles.label}>{t("booking.form.timeLabel")}</ThemedText>
                    <TimePicker
                      selectedTime={form.time}
                      onSelect={form.setTime}
                      minTime={form.timePickerBounds.min}
                      maxTime={form.timePickerBounds.max}
                      mutedBeforeMinutes={form.mutedBeforeMinutes}
                    />
                  </View>
                </View>

                {form.slotDateTime?.isNextDay && (
                  <View style={styles.nextDayHintRow}>
                    <Icon name="moon-outline" size="xs" color={mutedColor} />
                    <ThemedText
                      testID="next-day-hint"
                      style={[styles.nextDayHint, { color: mutedColor }]}
                    >
                      {t("common.timePicker.nextDayHint", {
                        date: fmtDateString(form.slotDateTime.calendarDate),
                        time: form.slotDateTime.time,
                      })}
                    </ThemedText>
                  </View>
                )}

                <View style={styles.fieldRow}>
                  <View style={[styles.fieldHalf, styles.field]}>
                    <ThemedText style={styles.label}>{t("booking.form.guestsLabel")}</ThemedText>
                    <Select
                      selectedValue={form.seats}
                      onSelect={(v) => form.setSeats(v as number)}
                      options={form.seatOptions}
                    />
                  </View>
                  <View style={[styles.fieldHalf, styles.field]}>
                    <ThemedText style={styles.label}>
                      {t("admin.bookings.form.durationLabel")}
                    </ThemedText>
                    <Select
                      selectedValue={form.durationMinutes}
                      onSelect={(v) => form.setDurationMinutes(v as number)}
                      options={form.durationOptions}
                    />
                  </View>
                </View>

                <View style={styles.fieldRow}>
                  <View style={[styles.fieldHalf, styles.field]}>
                    <ThemedText style={styles.label}>
                      {t("admin.bookings.form.guestNameOptional")}
                    </ThemedText>
                    <Input
                      placeholder={t("admin.bookings.form.namePlaceholder")}
                      value={form.guestName}
                      onChangeText={form.setGuestName}
                      autoCapitalize="words"
                    />
                  </View>
                  <View style={[styles.fieldHalf, styles.field]}>
                    <ThemedText style={styles.label}>
                      {t("admin.bookings.form.guestEmailOptional")}
                    </ThemedText>
                    <Input
                      placeholder={t("admin.bookings.form.emailPlaceholder")}
                      value={form.email}
                      onChangeText={form.setEmail}
                      keyboardType="email-address"
                      autoCapitalize="none"
                    />
                  </View>
                </View>

                <View style={styles.field}>
                  <ThemedText style={styles.label}>
                    {t("admin.bookings.form.specialRequests")}
                  </ThemedText>
                  <Input
                    placeholder={t("admin.bookings.form.specialRequestsPlaceholder")}
                    value={form.specialRequests}
                    onChangeText={form.setSpecialRequests}
                    maxLength={500}
                    multiline
                    numberOfLines={3}
                    style={styles.textarea}
                  />
                </View>

                <Button
                  size="md"
                  fullWidth
                  style={styles.submitBtn}
                  onPress={form.handleSubmit}
                  disabled={!form.isValid || form.submitting}
                  loading={form.submitting}
                >
                  {form.submitting
                    ? t("admin.bookings.newBookingModal.creating")
                    : t("admin.bookings.newBookingModal.submit")}
                </Button>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      <ConfirmModal
        visible={!!form.capacityWarning}
        title={t("admin.bookings.newBookingModal.overCapacityTitle")}
        message={form.capacityWarning ?? ""}
        confirmLabel={t("admin.bookings.newBookingModal.bookAnyway")}
        cancelLabel={t("admin.bookings.goBack")}
        onConfirm={() => {
          form.setCapacityWarning(null);
          form.doSubmit();
        }}
        onCancel={() => form.setCapacityWarning(null)}
      />
    </>
  );
}
