import { get, post, patch, put, del } from "../client";
import { apiErrorMessage } from "@/api/errors";
import type { PaymentPolicyDto } from "@/api/restaurants";
import type { BookingDetailDto } from "./bookings";

export interface CreateRestaurantRequest {
  name: string;
  address?: string;
}

export async function adminCreateRestaurant(
  req: CreateRestaurantRequest
): Promise<{ id: number; name: string; address?: string } | null> {
  try {
    const res = await post("/admin/restaurants", req);
    if (!res.ok) throw new Error("Failed to create restaurant");
    return await res.json();
  } catch (err) {
    console.error("adminCreateRestaurant error:", err);
    return null;
  }
}

export async function adminDeleteRestaurant(id: number): Promise<boolean> {
  try {
    const res = await del(`/admin/restaurants/${id}`);
    return res.ok;
  } catch (err) {
    console.error("adminDeleteRestaurant error:", err);
    return false;
  }
}

/** The pause request's one non-numeric duration: until today's service closes. */
export const PAUSE_REST_OF_TODAY = "endOfService";

export type PauseDuration = number | typeof PAUSE_REST_OF_TODAY;

export interface PauseResult {
  ok: boolean;
  /** When the pause lifts (UTC ISO), from the server, since "rest of today" is its call. */
  bookingsPausedUntil?: string;
  /** The server's error code on a refusal, e.g. `restaurant.no_service_left_today`. */
  code?: string;
}

/**
 * Pauses online bookings for `duration` minutes, or for the rest of today's service with
 * {@link PAUSE_REST_OF_TODAY}. The lift time comes back from the server either way, so a caller
 * never has to guess what "rest of today" resolved to.
 */
export async function pauseRestaurantBookings(
  id: number,
  duration: PauseDuration
): Promise<PauseResult> {
  try {
    const body = duration === PAUSE_REST_OF_TODAY ? { until: duration } : { minutes: duration };
    const res = await post(`/admin/restaurants/${id}/pause`, body);
    const data = await res.json().catch(() => ({}));
    return res.ok
      ? { ok: true, bookingsPausedUntil: data.bookingsPausedUntil }
      : { ok: false, code: data.code };
  } catch (err) {
    console.error("pauseRestaurantBookings error:", err);
    return { ok: false };
  }
}

export async function unpauseRestaurantBookings(id: number): Promise<boolean> {
  try {
    const res = await post(`/admin/restaurants/${id}/unpause`, {});
    return res.ok;
  } catch (err) {
    console.error("unpauseRestaurantBookings error:", err);
    return false;
  }
}

/** An extended booking that now runs into the next one on its table. */
export interface BookingOverrun {
  bookingId: number;
  tableName: string | null;
  nextBookingId: number;
  nextBookingAt: string;
}

export interface ExtendResult {
  ok: boolean;
  extendedBookings: BookingDetailDto[];
  overruns: BookingOverrun[];
  /** Bookings left alone because they would have gone over the maximum length. */
  skippedCount: number;
}

const EXTEND_FAILED: ExtendResult = {
  ok: false,
  extendedBookings: [],
  overruns: [],
  skippedCount: 0,
};

/** Extends every booking in progress at a location. */
export async function extendRestaurantBookings(id: number, minutes: number): Promise<ExtendResult> {
  try {
    const res = await post(`/admin/restaurants/${id}/extend`, { minutes });
    if (!res.ok) return EXTEND_FAILED;
    const data = await res.json();
    return {
      ok: true,
      extendedBookings: data.extendedBookings ?? [],
      overruns: data.overruns ?? [],
      skippedCount: data.skippedCount ?? 0,
    };
  } catch (err) {
    console.error("extendRestaurantBookings error:", err);
    return EXTEND_FAILED;
  }
}

/**
 * Takes back one {@link extendRestaurantBookings}. The server leaves alone any booking changed
 * since, so the count restored can be lower than the count sent. Null when the request failed.
 */
export async function undoExtendRestaurantBookings(
  id: number,
  minutes: number,
  extended: Pick<BookingDetailDto, "id" | "endTime">[]
): Promise<number | null> {
  try {
    const res = await post(`/admin/restaurants/${id}/extend/undo`, {
      minutes,
      bookings: extended.map((b) => ({ id: b.id, endTime: b.endTime })),
    });
    return res.ok ? (await res.json()).restoredCount : null;
  } catch (err) {
    console.error("undoExtendRestaurantBookings error:", err);
    return null;
  }
}

export interface SectionWithTables {
  id: number;
  name: string;
  tables: { id: number; name: string; seats: number }[];
}

export async function adminGetTables(restaurantId: number): Promise<SectionWithTables[]> {
  try {
    const res = await get(`/admin/restaurants/${restaurantId}/tables`);
    if (!res.ok) return [];
    return await res.json();
  } catch (err) {
    console.error("adminGetTables error:", err);
    return [];
  }
}

/** A location as the admin lists it — archived rows included, unlike `fetchRestaurants`. */
export interface AdminRestaurantSummary {
  id: number;
  name: string;
  timezone?: string;
  bookingsPausedUntil?: string;
  activeBookingsCount?: number;
  upcomingBookingsCount?: number;
  isArchived?: boolean;
}

export async function adminGetRestaurants(): Promise<AdminRestaurantSummary[]> {
  try {
    const res = await get("/admin/restaurants");
    if (!res.ok) return [];
    return await res.json();
  } catch (err) {
    console.error("adminGetRestaurants error:", err);
    return [];
  }
}

/** What deleting a location would destroy. Owner-only, like the delete itself. */
export interface RestaurantDeletePreview {
  id: number;
  name: string;
  isArchived: boolean;
  sectionCount: number;
  tableCount: number;
  tableGroupCount: number;
  bookingCount: number;
  upcomingBookingCount: number;
}

export async function adminGetRestaurantDeletePreview(
  id: number
): Promise<RestaurantDeletePreview | null> {
  try {
    const res = await get(`/admin/restaurants/${id}/delete-preview`);
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    console.error("adminGetRestaurantDeletePreview error:", err);
    return null;
  }
}

export async function adminSetRestaurantArchived(id: number, archived: boolean): Promise<boolean> {
  try {
    const res = await patch(`/admin/restaurants/${id}`, { isArchived: archived });
    return res.ok;
  } catch (err) {
    console.error("adminSetRestaurantArchived error:", err);
    return false;
  }
}

export async function adminGetSections(
  restaurantId: number
): Promise<{ id: number; name: string }[]> {
  try {
    const res = await get(`/admin/restaurants/${restaurantId}/sections`);
    if (!res.ok) return [];
    return await res.json();
  } catch (err) {
    console.error("adminGetSections error:", err);
    return [];
  }
}

/**
 * Persists a new display order for a restaurant's sections. Pass the full list of
 * section IDs in the desired order (used by the up/down move buttons — the caller
 * computes the swapped order locally and resends the whole list).
 */
export async function reorderSections(
  restaurantId: number,
  sectionIds: number[]
): Promise<boolean> {
  try {
    const res = await patch(`/admin/restaurants/${restaurantId}/sections/reorder`, {
      sectionIds,
    });
    return res.ok;
  } catch (err) {
    console.error("reorderSections error:", err);
    return false;
  }
}

export async function reorderTables(sectionId: number, tableIds: number[]): Promise<boolean> {
  try {
    const res = await patch(`/admin/sections/${sectionId}/tables/reorder`, {
      tableIds,
    });
    return res.ok;
  } catch (err) {
    console.error("reorderTables error:", err);
    return false;
  }
}

/** Saves a location's card-hold or deposit policy. Resolves to an error message, or null once saved. */
export async function adminUpdatePaymentPolicy(
  restaurantId: number,
  policy: PaymentPolicyDto
): Promise<string | null> {
  try {
    const res = await put(`/admin/restaurants/${restaurantId}/payment-policy`, policy);
    if (res.ok) return null;
    const body = await res.json().catch(() => ({}));
    return apiErrorMessage(body, "Failed to save the payment policy.");
  } catch {
    return "Failed to save the payment policy.";
  }
}
