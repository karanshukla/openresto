import { get, post, del, put } from "../client";
import { apiErrorMessage } from "@/api/errors";
import type { BookingPaymentDto } from "@/api/bookings";

export interface BookingDetailDto {
  id: number;
  restaurantId: number;
  restaurantName: string;
  /**
   * The location's IANA timezone. `date` is UTC and names no wall-clock time on its own, so
   * anything shown to or sent to a guest resolves through this, not the admin's browser zone.
   */
  timezone?: string;
  sectionId: number | null;
  sectionName: string;
  tableId: number | null;
  /**
   * Set when the booking reserves a combinable table group rather than a single table, in which
   * case `tableId` is null. Placing a booking on the floor has to branch on both or every group
   * booking is silently dropped.
   */
  tableGroupId?: number | null;
  tableName: string;
  date: string;
  endTime?: string;
  customerEmail: string | null;
  customerName?: string;
  seats: number;
  specialRequests?: string;
  bookingRef?: string;
  isCancelled?: boolean;
  cancelledAt?: string;
  /** What has happened at the sitting. Independent of `isCancelled`. */
  status?: BookingStatus;
  /** The statuses staff can move the booking to now, as the server decides them. */
  nextStatuses?: BookingStatus[];
  /** The status the last change can still be undone to, while the undo window is open. */
  undoStatus?: BookingStatus | null;
  /** Other bookings under the guest's email marked as no-shows; null where not counted. */
  previousNoShows?: number | null;
  /** The card hold or deposit, with whether it can be charged or released now. */
  payment?: BookingPaymentDto | null;
}

export type BookingStatus = "Booked" | "Arrived" | "Seated" | "Finished" | "NoShow";

export interface AdminCreateBookingRequest {
  restaurantId: number;
  sectionId: number;
  tableId: number;
  date: string;
  customerEmail?: string;
  customerName?: string;
  seats: number;
  specialRequests?: string;
  durationMinutes?: number;
}

export type BookingStatusFilter = "active" | "past" | "cancelled" | "noshow" | "all";

export async function getAdminBookings(
  restaurantId?: number,
  date?: string,
  status: BookingStatusFilter = "active",
  search?: string
): Promise<BookingDetailDto[]> {
  try {
    const params = new URLSearchParams();
    if (restaurantId != null) params.set("restaurantId", String(restaurantId));
    if (date) params.set("date", date);
    if (status !== "active") params.set("status", status);
    if (search) params.set("query", search);
    const query = params.toString() ? `?${params}` : "";
    const res = await get(`/admin/bookings${query}`);
    if (!res.ok) throw new Error("Failed to fetch admin bookings");
    return await res.json();
  } catch (err) {
    console.error("getAdminBookings error:", err);
    return [];
  }
}

/**
 * Free-text booking search across every location. One `query` param, matched server-side as a
 * substring of the customer name, the customer email and the booking reference at once — the
 * caller does not have to guess which field the admin typed.
 *
 * @see [admin.test.ts](../../tests/api/admin.test.ts) — pins that a partial name, a partial
 * email and a partial reference all go out as the same `query` param.
 */
export async function adminLookupBookings(query: string): Promise<BookingDetailDto[]> {
  return getAdminBookings(undefined, undefined, "all", query);
}

export async function getAdminBooking(id: number): Promise<BookingDetailDto | null> {
  try {
    const res = await get(`/admin/bookings/${id}`);
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    console.error("getAdminBooking error:", err);
    return null;
  }
}

export async function adminCreateBooking(
  req: AdminCreateBookingRequest
): Promise<BookingDetailDto | null> {
  const res = await post("/admin/bookings", req);

  if (res.status === 409) {
    const body = await res.json().catch(() => ({}));
    throw new Error(apiErrorMessage(body, "This table is already booked on that date."));
  }

  if (!res.ok) throw new Error("Failed to create booking");
  return await res.json();
}

/**
 * Throws with the server's reason when the extension is refused. `nextBookingAt` is set when the
 * booking now runs into the next one on its table.
 */
export async function adminExtendBooking(
  id: number,
  minutes: number
): Promise<{ endTime: string; nextBookingAt?: string | null }> {
  const res = await post(`/admin/bookings/${id}/extend`, { minutes });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(apiErrorMessage(body, "Failed to extend booking."));
  }
  return await res.json();
}

/**
 * Moves a booking along the floor, or back to `undoStatus` to take the last move back. Throws
 * with the server's reason when the move is refused, the same way cancelling does.
 */
export async function adminSetBookingStatus(
  id: number,
  status: BookingStatus
): Promise<BookingDetailDto> {
  const res = await post(`/admin/bookings/${id}/status`, { status });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(apiErrorMessage(body, "Failed to update the booking's status."));
  }
  return await res.json();
}

export async function adminDeleteBooking(id: number): Promise<true> {
  try {
    const res = await post(`/admin/bookings/${id}/cancel`);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(apiErrorMessage(body, "Failed to cancel the booking."));
    }
    return true;
  } catch (err) {
    console.error("adminDeleteBooking error:", err);
    throw err;
  }
}

export async function adminPurgeBooking(id: number): Promise<boolean> {
  try {
    const res = await del(`/admin/bookings/${id}`);
    return res.ok;
  } catch (err) {
    console.error("adminPurgeBooking error:", err);
    return false;
  }
}

export async function sendBookingEmail(
  bookingId: number,
  subject: string,
  body: string
): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await post(`/admin/bookings/${bookingId}/email`, { subject, body });
    const data = await res.json();
    return { ok: res.ok, message: data.message };
  } catch {
    return { ok: false, message: "Network error." };
  }
}

export async function adminRestoreBooking(id: number): Promise<boolean> {
  try {
    const res = await post(`/admin/bookings/${id}/restore`);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(apiErrorMessage(body, "Failed to restore booking"));
    }
    return true;
  } catch (err) {
    console.error("adminRestoreBooking error:", err);
    throw err;
  }
}

export interface AdminUpdateBookingRequest {
  restaurantId?: number;
  sectionId?: number;
  tableId?: number;
  date?: string;
  seats?: number;
  customerEmail?: string;
  customerName?: string;
  specialRequests?: string;
  durationMinutes?: number;
}

export async function adminUpdateBookingFull(
  id: number,
  req: AdminUpdateBookingRequest
): Promise<BookingDetailDto | null> {
  try {
    const res = await put(`/admin/bookings/${id}`, req);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(apiErrorMessage(body, "Failed to update booking"));
    }
    return await res.json();
  } catch (err) {
    console.error("adminUpdateBookingFull error:", err);
    throw err;
  }
}

/** Charges the no-show or late-cancellation fee to the guest's saved card. A decline comes back on the booking, not as an error. */
export async function adminChargeBookingPayment(id: number): Promise<BookingDetailDto> {
  const res = await post(`/admin/bookings/${id}/payment/charge`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(apiErrorMessage(body, "Failed to charge the fee."));
  }
  return await res.json();
}

/** Waives a card hold or refunds a deposit. */
export async function adminReleaseBookingPayment(id: number): Promise<BookingDetailDto> {
  const res = await post(`/admin/bookings/${id}/payment/release`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(apiErrorMessage(body, "Failed to release the payment."));
  }
  return await res.json();
}
