import { get } from "../client";
import type { BookingDetailDto, BookingStatus } from "./bookings";
import type { AdminRestaurantSummary } from "./restaurants";

export interface AdminOverviewDto {
  totalRestaurants: number;
  totalBookings: number;
  todayBookings: number;
  totalSeats: number;
  activeHoldsCount?: number;
  /** Every active location, with its pause and bookings in progress. */
  locations?: AdminRestaurantSummary[];
  /** Bookings marked as no-shows today, each location's day in its own timezone. */
  todayNoShowsCount?: number;
  scheduleConflictsCount?: number;
  scheduleConflictLocationIds?: number[];
  occupancyData?: number[];
  occupancyDates?: string[];
  occupancyCounts?: number[];
  todayBookingsList?: BookingDetailDto[];
  todayPacing?: LocationPacingDto[];
  upcomingDays?: UpcomingDayDto[];
}

/** Bookings and guests across every location on one of the days after today. */
export interface UpcomingDayDto {
  /** ISO calendar date. */
  date: string;
  bookings: number;
  guests: number;
}

/** Today's covers per slot at a location with a cover cap. Slots with no arrivals are left out. */
export interface LocationPacingDto {
  restaurantId: number;
  restaurantName: string;
  maxCoversPerSlot: number;
  /** `time` is the slot start as local "HH:mm". */
  slots: { time: string; covers: number }[];
}

export interface BookingSummaryDto {
  id: number;
  date: string;
  endTime?: string;
  customerEmail: string | null;
  customerName?: string;
  seats: number;
  restaurantName: string;
  bookingRef: string;
  isCancelled?: boolean;
  status?: BookingStatus;
}

export interface AdminDashboardStats {
  todayCount: number;
  activeHoldsCount: number;
  locations: AdminRestaurantSummary[];
  noShowCount: number;
  scheduleConflictsCount: number;
  scheduleConflictLocationIds: number[];
  /** Guests on today's bookings, leaving out cancellations and no-shows. */
  todayGuests: number;
  /** Today's bookings that have not started yet. */
  stillToCome: number;
  occupancyData: number[];
  occupancyDates: string[];
  occupancyCounts: number[];
  recentBookings: BookingSummaryDto[];
  pacing: LocationPacingDto[];
  upcomingDays: UpcomingDayDto[];
}

export async function getAdminOverview(): Promise<AdminOverviewDto | null> {
  try {
    const res = await get("/admin/overview");
    if (!res.ok) throw new Error("Failed to fetch overview");
    return await res.json();
  } catch (err) {
    console.error("getAdminOverview error:", err);
    return null;
  }
}

const MAX_LISTED_BOOKINGS = 8;

export async function getAdminDashboardStats(): Promise<AdminDashboardStats | null> {
  try {
    const overview = await getAdminOverview();
    if (!overview) return null;

    const now = new Date();
    const today = overview.todayBookingsList ?? [];
    const expected = today.filter((b) => !b.isCancelled && b.status !== "NoShow");
    return {
      todayCount: overview.todayBookings,
      activeHoldsCount: overview.activeHoldsCount ?? 0,
      locations: overview.locations ?? [],
      noShowCount: overview.todayNoShowsCount ?? 0,
      scheduleConflictsCount: overview.scheduleConflictsCount ?? 0,
      scheduleConflictLocationIds: overview.scheduleConflictLocationIds ?? [],
      todayGuests: expected.reduce((sum, b) => sum + b.seats, 0),
      stillToCome: expected.filter((b) => new Date(b.date) > now).length,
      occupancyData: overview.occupancyData ?? [],
      occupancyDates: overview.occupancyDates ?? [],
      occupancyCounts: overview.occupancyCounts ?? [],
      recentBookings: today
        .map((b) => ({
          id: b.id,
          date: b.date,
          endTime: b.endTime,
          customerEmail: b.customerEmail,
          customerName: b.customerName,
          seats: b.seats,
          restaurantName: b.restaurantName,
          bookingRef: b.bookingRef ?? "",
          isCancelled: b.isCancelled,
          status: b.status,
        }))
        .filter((b) => {
          const end = b.endTime
            ? new Date(b.endTime)
            : new Date(new Date(b.date).getTime() + 60 * 60 * 1000);
          return end >= now;
        })
        .slice(0, MAX_LISTED_BOOKINGS),
      pacing: overview.todayPacing ?? [],
      upcomingDays: overview.upcomingDays ?? [],
    };
  } catch (err) {
    console.error("getAdminDashboardStats error:", err);
    return null;
  }
}
