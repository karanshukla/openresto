import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  adminUpdateBookingFull,
  type AdminUpdateBookingRequest,
  type BookingDetailDto,
} from "@/api/admin";
import { fetchRestaurants, type RestaurantDto, type SectionDto } from "@/api/restaurants";
import { ServiceDateTime } from "@/utils/serviceDateTime";
import {
  DURATION_OPTIONS,
  formatDurationLabel,
} from "@/components/admin/settings/restaurantInfoHelpers";
import { defaultDurationFor } from "@/utils/turnTimes";

function bookingDurationMinutes(b: BookingDetailDto, restaurant?: RestaurantDto): number {
  if (b.endTime) {
    const mins = Math.round((new Date(b.endTime).getTime() - new Date(b.date).getTime()) / 60000);
    if (mins > 0) return mins;
  }
  return defaultDurationFor(restaurant, b.seats);
}

export function useBookingEditForm({
  booking,
  onSaved,
  onError,
}: {
  booking: BookingDetailDto | null;
  onSaved: (updated: BookingDetailDto | null, movedFrom: string) => void;
  onError: (message: string) => void;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [restaurants, setRestaurants] = useState<RestaurantDto[] | null>(null);
  const [loadingRestaurants, setLoadingRestaurants] = useState(false);
  const [editSeats, setEditSeats] = useState("1");
  const [pickedDurationMinutes, setPickedDurationMinutes] = useState<number | null>(null);
  const [editEmail, setEditEmail] = useState("");
  const [editCustomerName, setEditCustomerName] = useState("");
  const [editSpecialRequests, setEditSpecialRequests] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editTime, setEditTime] = useState("");
  const [editTableId, setEditTableId] = useState<number | null>(null);
  const [editSectionId, setEditSectionId] = useState<number | null>(null);
  const [editRestaurantId, setEditRestaurantId] = useState<number | null>(null);
  const [editLoading, setEditLoading] = useState(false);
  const [capacityWarning, setCapacityWarning] = useState<string | null>(null);

  const syncEditDateTime = (b: BookingDetailDto, list: RestaurantDto[]) => {
    const restaurant = list.find((r) => r.id === b.restaurantId);
    const slotDateTime = ServiceDateTime.fromDate(
      b.date,
      restaurant ?? {},
      b.timezone ?? restaurant?.timezone
    );
    setEditDate(slotDateTime.serviceDate);
    setEditTime(slotDateTime.time);
  };

  const resetFromBooking = (b: BookingDetailDto, list: RestaurantDto[] = []) => {
    setEditSeats(String(b.seats));
    setPickedDurationMinutes(null);
    setEditEmail(b.customerEmail ?? "");
    setEditCustomerName(b.customerName ?? "");
    setEditSpecialRequests(b.specialRequests ?? "");
    setEditTableId(b.tableId);
    setEditSectionId(b.sectionId);
    setEditRestaurantId(b.restaurantId);
    syncEditDateTime(b, list);
  };

  useEffect(() => {
    if (!editing || restaurants !== null) return;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoadingRestaurants(true);
    fetchRestaurants()
      .then((data) => {
        if (cancelled) return;
        setRestaurants(data);
        if (booking) syncEditDateTime(booking, data);
      })
      .finally(() => {
        if (!cancelled) setLoadingRestaurants(false);
      });
    return () => {
      cancelled = true;
    };
  }, [editing, restaurants, booking]);

  const restaurantList = restaurants ?? [];
  const selectedRestaurant = restaurantList.find((r) => r.id === editRestaurantId) ?? null;
  const sections: SectionDto[] = selectedRestaurant?.sections ?? [];
  const selectedSection = sections.find((s) => s.id === editSectionId);
  const tables = selectedSection?.tables ?? [];

  const handleRestaurantChange = (value: string | number) => {
    const nextId = Number(value);
    setEditRestaurantId(nextId);
    const restaurant = restaurantList.find((r) => r.id === nextId);
    const firstSection = restaurant?.sections[0];
    setEditSectionId(firstSection?.id ?? null);
    setEditTableId(firstSection?.tables[0]?.id ?? null);
  };

  const handleSectionChange = (value: string | number) => {
    const nextId = Number(value);
    setEditSectionId(nextId);
    const section = sections.find((s) => s.id === nextId);
    setEditTableId(section?.tables[0]?.id ?? null);
  };

  const handleStartEdit = () => {
    if (booking) {
      resetFromBooking(booking, restaurantList);
    }
    setEditing(true);
  };

  const handleCancelEdit = () => {
    setEditing(false);
    if (booking) {
      resetFromBooking(booking, restaurantList);
    }
  };

  const currentRestaurant = restaurantList.find((r) => r.id === editRestaurantId);

  const handleSaveEdit = async () => {
    if (!booking || loadingRestaurants) return;
    const seats = parseInt(editSeats, 10);
    if (isNaN(seats) || seats < 1) {
      onError(t("admin.bookings.detail.invalidSeats"));
      return;
    }
    if (!editDate || !editTime) {
      onError(t("admin.bookings.detail.dateTimeRequired"));
      return;
    }
    const currentTable = currentRestaurant?.sections
      .flatMap((s) => s.tables)
      .find((tbl) => tbl.id === editTableId);
    if (currentTable && seats > currentTable.seats) {
      setCapacityWarning(
        t("admin.bookings.newBookingModal.overCapacityMessage", {
          tableSeats: t("booking.form.seatsCount", { count: currentTable.seats }),
          guests: t("booking.form.partySize", { count: seats }),
        })
      );
      return;
    }
    await saveEdit(booking, seats);
  };

  const confirmOverCapacity = async () => {
    setCapacityWarning(null);
    if (booking) await saveEdit(booking, parseInt(editSeats, 10));
  };

  const saveEdit = async (target: BookingDetailDto, seats: number) => {
    setEditLoading(true);
    try {
      const slotDateTime = ServiceDateTime.fromService(
        editDate,
        editTime,
        currentRestaurant ?? {},
        currentRestaurant?.timezone
      );
      const updateData: AdminUpdateBookingRequest = {
        restaurantId: editRestaurantId ?? undefined,
        sectionId: editSectionId ?? undefined,
        tableId: editTableId ?? undefined,
        date: slotDateTime.toUtcIso(),
        seats,
        durationMinutes: pickedDurationMinutes ?? undefined,
        customerEmail: editEmail.trim(),
        customerName: editCustomerName.trim(),
        specialRequests: editSpecialRequests.trim(),
      };

      const movedFrom = target.date;
      const updated = await adminUpdateBookingFull(target.id, updateData);
      setEditing(false);
      onSaved(updated, movedFrom);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : t("admin.bookings.detail.failedToUpdate");
      onError(message);
    }
    setEditLoading(false);
  };

  const restaurantOptions = restaurantList.map((r) => ({ label: r.name, value: r.id }));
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
  const editDurationMinutes =
    pickedDurationMinutes ??
    (booking
      ? bookingDurationMinutes(
          booking,
          restaurantList.find((r) => r.id === booking.restaurantId)
        )
      : 60);
  const durationOptions = DURATION_OPTIONS.some((o) => o.value === editDurationMinutes)
    ? DURATION_OPTIONS
    : [
        ...DURATION_OPTIONS,
        { value: editDurationMinutes, label: formatDurationLabel(editDurationMinutes) },
      ].sort((a, b) => Number(a.value) - Number(b.value));

  return {
    editing,
    setEditing,
    loadingRestaurants,
    editSeats,
    setEditSeats,
    editDurationMinutes,
    setEditDurationMinutes: setPickedDurationMinutes,
    editEmail,
    setEditEmail,
    editCustomerName,
    setEditCustomerName,
    editSpecialRequests,
    setEditSpecialRequests,
    editDate,
    setEditDate,
    editTime,
    setEditTime,
    editTableId,
    setEditTableId,
    editSectionId,
    editRestaurantId,
    editLoading,
    selectedRestaurant,
    restaurantOptions,
    sectionOptions,
    tableOptions,
    seatOptions,
    durationOptions,
    resetFromBooking,
    handleRestaurantChange,
    handleSectionChange,
    handleStartEdit,
    handleCancelEdit,
    handleSaveEdit,
    capacityWarning,
    confirmOverCapacity,
    dismissCapacityWarning: () => setCapacityWarning(null),
  };
}
