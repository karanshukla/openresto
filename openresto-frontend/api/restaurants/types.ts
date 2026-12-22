export interface TableDto {
  id: number;
  name?: string | null;
  seats: number;
  sortOrder?: number;
  /** Kept for walk-ins: never offered online, still seatable by staff. */
  walkInOnly?: boolean;
}

export interface SectionDto {
  id: number;
  name: string;
  sortOrder?: number;
  tables: TableDto[];
}

/**
 * A combinable-table group (#271/#273): physical tables an admin flagged as combinable, bookable
 * as one unit for larger parties. `combinedSeats` is the stored capacity; `members` are the
 * physical tables pushed together.
 */
export interface TableGroupDto {
  id: number;
  name?: string | null;
  combinedSeats: number;
  members: TableDto[];
}

/**
 * Best-effort preview of what a table/section delete would orphan. `bookings` is the count of
 * non-cancelled *future* bookings that would lose their table/section reference (the FK-null the
 * delete already performs). Null/undefined when the impact read failed or is unavailable — callers
 * fall back to generic copy rather than blocking the delete.
 */
export interface DeleteImpactDto {
  bookings: number;
}

/** Why an upcoming booking no longer fits its location's current schedule. */
/**
 * Every reason means the guest arrives to a closed restaurant. A walk-in-only location or day
 * is deliberately not one: it stops new online bookings, it does not close the location, so a
 * sitting already on the books stands.
 */
export type ScheduleConflictReason =
  "closedDay" | "outsideHours" | "closedDate" | "outsideSpecialHours";

/**
 * An upcoming booking the location's current schedule would no longer accept. Editing hours,
 * open days or the walk-in policy leaves the bookings already taken exactly where they are, so
 * this read is the only thing that surfaces the guests the edit stranded.
 */
export interface ScheduleConflictDto {
  bookingId: number;
  bookingRef: string;
  customerName?: string | null;
  /** Sitting start, UTC. */
  date: string;
  seats: number;
  reason: ScheduleConflictReason;
}

/** What a date exception does to the weekly schedule on its date. Mirrors the backend wire names. */
export type DateExceptionType = "closed" | "specialHours" | "walkInOnly";

/**
 * One date that departs from the weekly schedule: closed (no service), special hours (its own
 * open/close and last booking, replacing the weekly hours and opening the date even on a closed
 * weekday) or walk-in only (open on the weekly hours, no online bookings). `open`, `close` and
 * `lastBooking` are set for `specialHours` only.
 */
export interface DateExceptionDto {
  /** Local calendar date, "YYYY-MM-DD". */
  date: string;
  type: DateExceptionType;
  open?: string | null;
  close?: string | null;
  lastBooking?: string | null;
}

/** A party of `minSeats` or more holds its table for `minutes`, up to the next rule. */
export interface TurnTimeDto {
  minSeats: number;
  minutes: number;
}

export interface DayHoursDto {
  /** ISO 8601 day number: 1=Monday … 7=Sunday. */
  day: number;
  open: string;
  close: string;
  /**
   * Latest start ("HH:mm") a guest may book online that day, inside the day's own window.
   * Absent or null means bookings run up to `close`; the hours shown to guests are unchanged.
   */
  lastBooking?: string | null;
  /**
   * The day's named services when it closes in between, in order. `open`, `close` and
   * `lastBooking` then span all of them. Absent or null for a day served straight through.
   */
  periods?: ServicePeriodDto[] | null;
}

export interface ServicePeriodDto {
  name: string;
  open: string;
  close: string;
  lastBooking?: string | null;
}

/**
 * Shape of the booking reference handed to customers. Mirrors the backend
 * `BookingRefFormat` enum, which serialises as its member name.
 */
export type BookingRefFormat = "AlphaNumeric" | "Numeric";

export interface RestaurantDto {
  id: number;
  name: string;
  address?: string | null;
  openTime: string;
  closeTime: string;
  /** Resolved hours for every day of the week (7 entries) when provided by the API. */
  openHours?: DayHoursDto[];
  /**
   * Restaurant-wide latest start a guest may book online, or null when bookings run up to
   * closing time. Each `openHours` entry carries the resolved per-day value.
   */
  lastBookingTime?: string | null;
  openDays: string;
  timezone: string;
  tags?: string[];
  imageUrl?: string | null;
  /** Optional blurb shown on the location detail page (supports [label](url) links). */
  description?: string | null;
  /** Optional link to this location's menu (PDF, page, etc.). */
  menuUrl?: string | null;
  /** Optional contact phone for this location; falls back to the brand phone when absent. */
  phoneNumber?: string | null;
  /** Optional contact email for this location; falls back to the brand email when absent. */
  emailAddress?: string | null;
  isArchived?: boolean;
  /** When true the whole location is walk-in only — the booking flow is disabled. */
  walkInOnly?: boolean;
  /** Comma-separated ISO days (1=Monday … 7=Sunday) that are walk-in only ("" when none). */
  walkInDays?: string;
  defaultBookingDurationMinutes?: number;
  /** Sitting lengths by party size, smallest party first. Empty when every party gets the default. */
  turnTimes?: TurnTimeDto[];
  /** Step (minutes) between selectable booking start times (15/30/60). */
  bookingSlotIntervalMinutes?: number;
  /** Max allowed spare seats over party size, or null for unrestricted (off). */
  maxTableOversizeSeats?: number | null;
  /** Most guests whose online bookings may start in one slot, or null for no cap. */
  maxCoversPerSlot?: number | null;
  /** False when guests choose only a section and the server picks the table. */
  guestsChooseTable?: boolean;
  /** Format of references minted for new bookings; existing bookings keep theirs. */
  bookingRefFormat?: BookingRefFormat;
  /** Dates that depart from the weekly schedule, earliest first. Empty or absent when none. */
  dateExceptions?: DateExceptionDto[];
  /** How many days ahead guests may book online (0 is today only), or null for no limit. */
  maxBookingDaysAhead?: number | null;
  /** Least notice, in minutes, an online booking must give, or null for none. */
  minBookingNoticeMinutes?: number | null;
  /** Smallest party that may book online, or null for 1. */
  minOnlinePartySize?: number | null;
  /** Largest party that may book online; bigger parties are asked to get in touch. Null is no limit. */
  maxOnlinePartySize?: number | null;
  /** Card hold or deposit asked of online guests; enforced only when `brand.paymentsEnabled`. */
  paymentPolicy?: PaymentPolicyDto;
  sections: SectionDto[];
  /** Combinable-table groups defined for this restaurant (#271/#273). Empty/undefined when none. */
  groups?: TableGroupDto[];
}

export interface SocialLinkDto {
  id: number;
  label: string;
  url: string;
  iconKey: string;
  sortOrder: number;
}

export interface UpdateRestaurantRequest {
  name: string;
  /** For the address, caps and limits, null clears and undefined leaves the stored value alone. */
  address?: string | null;
  openTime?: string;
  closeTime?: string;
  openHours?: DayHoursDto[];
  /** Empty string clears; undefined leaves the stored value alone. */
  lastBookingTime?: string;
  openDays?: string;
  timezone?: string;
  tags?: string | null;
  defaultBookingDurationMinutes?: number;
  turnTimes?: TurnTimeDto[];
  bookingSlotIntervalMinutes?: number;
  maxTableOversizeSeats?: number | null;
  maxCoversPerSlot?: number | null;
  guestsChooseTable?: boolean;
  bookingRefFormat?: BookingRefFormat;
  walkInOnly?: boolean;
  walkInDays?: string;
  /** Replaces the stored list; `[]` clears it, undefined leaves it alone. */
  dateExceptions?: DateExceptionDto[];
  maxBookingDaysAhead?: number | null;
  minBookingNoticeMinutes?: number | null;
  minOnlinePartySize?: number | null;
  maxOnlinePartySize?: number | null;
  description?: string | null;
  menuUrl?: string | null;
  phoneNumber?: string | null;
  emailAddress?: string | null;
}

export type GuestPaymentMode = "None" | "CardHold" | "Deposit";

/** A location's card-hold or deposit policy (#516). Amounts are in the currency's minor unit. */
export interface PaymentPolicyDto {
  mode: GuestPaymentMode;
  amountPerGuest: number;
  flatAmount: number;
  /** Lower-case ISO 4217 code, e.g. "eur". */
  currency?: string | null;
  /** Parties below this book without paying; null applies to every party. */
  minPartySize?: number | null;
  cancellationCutoffHours: number;
}
