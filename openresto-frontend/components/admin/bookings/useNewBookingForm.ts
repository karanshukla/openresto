import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { adminCreateBooking } from "@/api/admin";
import { fetchRestaurants, type RestaurantDto, type SectionDto } from "@/api/restaurants";
import { isoDate } from "@/utils/formatters";
import { bookingTimePickerBounds, getHoursForDate } from "@/utils/openingHours";
import { ServiceDateTime } from "@/utils/serviceDateTime";
import { defaultDurationFor } from "@/utils/turnTimes";
import { DURATION_OPTIONS } from "@/components/admin/settings/restaurantInfoHelpers";
import { isValidEmail } from "@/utils/validation";
import {
  initialTimeForDate,
  nextSlotFrom,
  pastTimeCutoffMinutes,
  roundUpDateToQuarterHour,
  todayDate,
} from "./newBookingTimeHelpers";

export function useNewBookingForm({
  visible,
  initialRestaurantId,
  initialDate,
  onCreated,
  onClose,
}: {
  visible: boolean;
  initialRestaurantId?: number | null;
  initialDate?: string | null;
  onCreated: (bookingId: number) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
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
  const [durationOverride, setDurationOverride] = useState<number | undefined>();
  const [email, setEmail] = useState("");
  const [guestName, setGuestName] = useState("");
  const [specialRequests, setSpecialRequests] = useState("");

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
      setSubmitting(false);
      setError(null);
      setCapacityWarning(null);
      setEmail("");
      setGuestName("");
      setSpecialRequests("");
      setSeats(2);
      setDurationOverride(undefined);
      setDate(todayDate());
    }
  }, [visible]);

  const selectedRestaurant = restaurants.find((r) => r.id === restaurantId);
  const sections: SectionDto[] = selectedRestaurant?.sections ?? [];
  const selectedSection = sections.find((s) => s.id === sectionId);
  const tables = selectedSection?.tables ?? [];

  const handleRestaurantChange = (id: string | number) => {
    setRestaurantId(id as number);
    setDurationOverride(undefined);
    const r = restaurants.find((x) => x.id === id);
    const sec = r?.sections[0];
    setSectionId(sec?.id);
    setTableId(sec?.tables[0]?.id);
  };

  const handleSeatsChange = (value: number) => {
    setSeats(value);
    setDurationOverride(undefined);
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

  const durationMinutes = durationOverride ?? defaultDurationFor(selectedRestaurant, seats);

  const emailTrimmed = email.trim();
  const isValid =
    !!restaurantId &&
    !!sectionId &&
    !!tableId &&
    (emailTrimmed === "" || isValidEmail(emailTrimmed)) &&
    !!date &&
    !!time;

  const doSubmit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const slotDateTime = ServiceDateTime.fromService(
        date,
        time,
        selectedRestaurant ?? {},
        selectedRestaurant?.timezone
      );
      const result = await adminCreateBooking({
        restaurantId: restaurantId!,
        sectionId: sectionId!,
        tableId: tableId!,
        date: slotDateTime.toUtcIso(),
        customerEmail: email.trim() || undefined,
        customerName: guestName.trim() || undefined,
        seats,
        specialRequests: specialRequests.trim() || undefined,
        durationMinutes,
      });
      if (result) {
        onCreated(result.id);
        onClose();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("admin.bookings.newBookingModal.createError")
      );
    } finally {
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
    date && time
      ? ServiceDateTime.fromService(
          date,
          time,
          selectedRestaurant ?? {},
          selectedRestaurant?.timezone
        )
      : null;

  return {
    loading,
    submitting,
    error,
    capacityWarning,
    setCapacityWarning,
    restaurantId,
    sectionId,
    tableId,
    setTableId,
    date,
    time,
    setTime,
    seats,
    setSeats: handleSeatsChange,
    durationMinutes,
    setDurationMinutes: setDurationOverride,
    durationOptions: DURATION_OPTIONS,
    email,
    setEmail,
    guestName,
    setGuestName,
    specialRequests,
    setSpecialRequests,
    isValid,
    restaurantOptions,
    sectionOptions,
    tableOptions,
    seatOptions,
    timePickerBounds,
    mutedBeforeMinutes,
    slotDateTime,
    handleRestaurantChange,
    handleSectionChange,
    handleDateSelect,
    handleSubmit,
    doSubmit,
  };
}
