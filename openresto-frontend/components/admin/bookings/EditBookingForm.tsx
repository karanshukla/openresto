import { View, ActivityIndicator } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import { theme } from "@/theme/theme";
import Input from "@/components/common/Input";
import Select from "@/components/common/Select";
import DatePicker from "@/components/common/DatePicker";
import TimePicker from "@/components/common/TimePicker";
import { Icon } from "@/components/common/Icon";
import { bookingDetailStyles as styles } from "./booking-detail.styles";
import { bookingTimePickerBounds, getHoursForDate } from "@/utils/openingHours";
import { ServiceDateTime } from "@/utils/serviceDateTime";
import { fmtDateString } from "@/utils/formatters";
import { useAppTheme } from "@/hooks/use-app-theme";

interface RestaurantDto {
  openTime?: string;
  closeTime?: string;
  openHours?: { day: number; open: string; close: string }[];
  timezone?: string;
}

interface EditBookingFormProps {
  borderColor: string;
  loadingRestaurants: boolean;
  restaurantOptions: { label: string; value: number }[];
  sectionOptions: { label: string; value: number }[];
  tableOptions: { label: string; value: number }[];
  seatOptions: { label: string; value: number }[];
  durationOptions: { label: string; value: string | number }[];
  editRestaurantId: number | null;
  editSectionId: number | null;
  editTableId: number | null;
  editSeats: string;
  editDurationMinutes: number;
  editEmail: string;
  editCustomerName: string;
  editSpecialRequests: string;
  editDate: string;
  editTime: string;
  selectedRestaurant: RestaurantDto | null;
  setEditTableId: (id: number) => void;
  setEditSeats: (s: string) => void;
  setEditDurationMinutes: (m: number) => void;
  setEditEmail: (e: string) => void;
  setEditCustomerName: (n: string) => void;
  setEditSpecialRequests: (s: string) => void;
  setEditDate: (d: string) => void;
  setEditTime: (t: string) => void;
  handleRestaurantChange: (v: string | number) => void;
  handleSectionChange: (v: string | number) => void;
}

export function EditBookingForm({
  borderColor,
  loadingRestaurants,
  restaurantOptions,
  sectionOptions,
  tableOptions,
  seatOptions,
  durationOptions,
  editRestaurantId,
  editSectionId,
  editTableId,
  editSeats,
  editDurationMinutes,
  editEmail,
  editCustomerName,
  editSpecialRequests,
  editDate,
  editTime,
  selectedRestaurant,
  setEditTableId,
  setEditSeats,
  setEditDurationMinutes,
  setEditEmail,
  setEditCustomerName,
  setEditSpecialRequests,
  setEditDate,
  setEditTime,
  handleRestaurantChange,
  handleSectionChange,
}: EditBookingFormProps) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const selectedDayHours = getHoursForDate(selectedRestaurant ?? {}, editDate);
  const timePickerBounds = bookingTimePickerBounds({
    ...selectedDayHours,
    lastBooking: null,
  });
  const slotDateTime =
    editDate && editTime
      ? ServiceDateTime.fromService(
          editDate,
          editTime,
          selectedRestaurant ?? {},
          selectedRestaurant?.timezone
        )
      : null;
  return (
    <View style={[styles.section, { borderColor }]}>
      {loadingRestaurants ? (
        <ActivityIndicator size="small" color={theme.colors.primary} />
      ) : (
        <>
          <ThemedText style={styles.label}>{t("admin.bookings.form.restaurant")}</ThemedText>
          <Select
            selectedValue={editRestaurantId ?? undefined}
            onSelect={handleRestaurantChange}
            options={restaurantOptions}
          />

          <View style={styles.fieldRow}>
            <View style={styles.fieldHalf}>
              <ThemedText style={styles.label}>{t("booking.form.sectionLabel")}</ThemedText>
              <Select
                selectedValue={editSectionId ?? undefined}
                onSelect={handleSectionChange}
                options={sectionOptions}
              />
            </View>
            <View style={styles.fieldHalf}>
              <ThemedText style={styles.label}>{t("booking.form.tableLabel")}</ThemedText>
              <Select
                selectedValue={editTableId ?? undefined}
                onSelect={(v) => setEditTableId(v as number)}
                options={tableOptions}
              />
            </View>
          </View>

          <View style={styles.fieldRow}>
            <View style={styles.fieldHalf}>
              <ThemedText style={styles.label}>{t("booking.form.dateLabel")}</ThemedText>
              <DatePicker selectedDate={editDate} onSelect={setEditDate} />
            </View>
            <View style={styles.fieldHalf}>
              <ThemedText style={styles.label}>{t("booking.form.timeLabel")}</ThemedText>
              <TimePicker
                selectedTime={editTime}
                onSelect={setEditTime}
                minTime={timePickerBounds.min}
                maxTime={timePickerBounds.max}
              />
            </View>
          </View>

          {slotDateTime?.isNextDay && (
            <View style={styles.nextDayHintRow}>
              <Icon name="moon-outline" size="xs" color={colors.muted} />
              <ThemedText
                testID="next-day-hint"
                style={[styles.nextDayHint, { color: colors.muted }]}
              >
                {t("common.timePicker.nextDayHint", {
                  date: fmtDateString(slotDateTime.calendarDate),
                  time: slotDateTime.time,
                })}
              </ThemedText>
            </View>
          )}

          <View style={styles.fieldRow}>
            <View style={styles.fieldHalf}>
              <ThemedText style={styles.label}>{t("booking.form.guestsLabel")}</ThemedText>
              <Select
                selectedValue={Number(editSeats)}
                onSelect={(v) => setEditSeats(String(v))}
                options={seatOptions}
              />
            </View>
            <View style={styles.fieldHalf}>
              <ThemedText style={styles.label}>{t("admin.bookings.form.durationLabel")}</ThemedText>
              <Select
                selectedValue={editDurationMinutes}
                onSelect={(v) => setEditDurationMinutes(Number(v))}
                options={durationOptions}
              />
            </View>
          </View>

          <View style={styles.fieldRow}>
            <View style={styles.fieldHalf}>
              <ThemedText style={styles.label}>{t("admin.bookings.form.guestName")}</ThemedText>
              <Input
                placeholder={t("admin.bookings.form.namePlaceholder")}
                value={editCustomerName}
                onChangeText={setEditCustomerName}
                autoCapitalize="words"
              />
            </View>
            <View style={styles.fieldHalf}>
              <ThemedText style={styles.label}>{t("admin.bookings.form.guestEmail")}</ThemedText>
              <Input
                placeholder={t("admin.bookings.form.emailPlaceholder")}
                value={editEmail}
                onChangeText={setEditEmail}
                keyboardType="email-address"
                autoCapitalize="none"
              />
            </View>
          </View>

          <ThemedText style={styles.label}>{t("admin.bookings.form.specialRequests")}</ThemedText>
          <Input
            placeholder={t("admin.bookings.form.specialRequestsPlaceholder")}
            value={editSpecialRequests}
            onChangeText={setEditSpecialRequests}
            maxLength={500}
            multiline
            numberOfLines={3}
            style={styles.textarea}
          />
        </>
      )}
    </View>
  );
}
