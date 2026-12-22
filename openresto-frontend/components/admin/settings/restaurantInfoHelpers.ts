import type { LocationTab } from "./locationTabs";
import type { TFunction } from "i18next";
import type { BookingRefFormat, DayHoursDto, RestaurantDto, TurnTimeDto } from "@/api/restaurants";
import type { SelectOption } from "@/components/common/Select";
import { getPeriodsForDay } from "@/utils/openingHours";
import { hasDuplicateTurnTimes } from "@/utils/turnTimes";
import { isValidEmail, isValidUrl, WEB_SCHEMES } from "@/utils/validation";
import { hoursSpanning, inOpeningOrder, type DayHoursState } from "./servicePeriodHelpers";

export const TIMEZONES = [
  "UTC",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Madrid",
  "Europe/Rome",
  "Europe/Amsterdam",
  "Europe/Brussels",
  "Europe/Zurich",
  "Europe/Vienna",
  "Europe/Warsaw",
  "Europe/Prague",
  "Europe/Budapest",
  "Europe/Athens",
  "Europe/Helsinki",
  "Europe/Stockholm",
  "Europe/Oslo",
  "Europe/Dublin",
  "Europe/Lisbon",
  "Europe/Moscow",
  "Europe/Istanbul",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Toronto",
  "America/Vancouver",
  "America/Mexico_City",
  "America/Sao_Paulo",
  "America/Buenos_Aires",
  "America/Bogota",
  "Asia/Tokyo",
  "Asia/Shanghai",
  "Asia/Hong_Kong",
  "Asia/Singapore",
  "Asia/Seoul",
  "Asia/Kolkata",
  "Asia/Dubai",
  "Asia/Bangkok",
  "Asia/Jakarta",
  "Asia/Kuala_Lumpur",
  "Asia/Manila",
  "Asia/Taipei",
  "Australia/Sydney",
  "Australia/Melbourne",
  "Australia/Perth",
  "Australia/Brisbane",
  "Pacific/Auckland",
  "Africa/Johannesburg",
  "Africa/Cairo",
  "Africa/Lagos",
  "Africa/Nairobi",
];

export const TIMEZONE_OPTIONS: SelectOption[] = TIMEZONES.map((tz) => ({
  value: tz,
  label: tz.replace(/_/g, " "),
}));

export function formatDurationLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (hours === 0) return `${remainder}m`;
  if (remainder === 0) return `${hours}h`;
  return `${hours}h ${remainder}m`;
}

// Must match the server-side allow-list (BookingDuration.AllowedMinutes).
export const DURATION_OPTIONS: SelectOption[] = [
  30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 420, 480,
].map((minutes) => ({ value: minutes, label: formatDurationLabel(minutes) }));

// Allowed start-time intervals — must match the server-side allow-list
// (RestaurantManagementService._allowedBookingSlotIntervalsMinutes). Kept small so
// availability slot generation can't be sent into a degenerate spin.
export const SLOT_INTERVAL_OPTIONS: SelectOption[] = [15, 30, 60].map((minutes) => ({
  value: minutes,
  label: formatDurationLabel(minutes),
}));

// Max spare-seats options for MaxTableOversizeSeats. The API models "unrestricted" as null,
// which a Select option value can't hold, so it travels through the picker as this sentinel.
// The cap rejects a table when (table.seats - partySize) exceeds the selection.
export const OVERSIZE_OFF = "off";

/**
 * `value` is the `MaxTableOversizeSeats` wire value (or the `OVERSIZE_OFF` sentinel for the
 * server's null) — only `label` localizes.
 * @see [RestaurantInfoForm.test.tsx](../../../tests/components/admin/settings/RestaurantInfoForm.test.tsx)
 * — pins the singular "+1 seat" against the plural "+2 seats".
 */
export function getOversizeOptions(t: TFunction): SelectOption[] {
  return [
    { value: OVERSIZE_OFF, label: t("admin.settings.restaurantInfo.oversizeOff") },
    ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((seats) => ({
      value: seats,
      label: t("admin.settings.restaurantInfo.oversizeSeats", { count: seats }),
    })),
  ];
}

/** `GuestsChooseTable` as a dropdown: the Select only carries strings and numbers. */
export const GUESTS_CHOOSE_TABLE = "table";
export const GUESTS_CHOOSE_SECTION = "section";

export function getGuestsChooseOptions(t: TFunction): SelectOption[] {
  return [
    { value: GUESTS_CHOOSE_TABLE, label: t("admin.settings.restaurantInfo.guestsChooseTable") },
    { value: GUESTS_CHOOSE_SECTION, label: t("admin.settings.restaurantInfo.guestsChooseSection") },
  ];
}

// Booking reference formats — values must match the backend BookingRefFormat member names,
// which is what the API accepts and returns.
export function getBookingRefFormatOptions(
  t: TFunction
): { value: BookingRefFormat; label: string }[] {
  return [
    { value: "AlphaNumeric", label: t("admin.settings.restaurantInfo.refFormatWords") },
    { value: "Numeric", label: t("admin.settings.restaurantInfo.refFormatNumbers") },
  ];
}

// Mirrors the backend ContactLimits caps so the admin sees the ceiling before the round-trip.
export const MAX_PHONE_LENGTH = 32;
export const MAX_EMAIL_LENGTH = 254;

// Mirrors the backend MediaController._maxMenuBytes cap. A file picker pre-check keeps the
// UX instantaneous for oversize uploads instead of waiting on the server's 400 response.
export const MAX_MENU_BYTES = 10 * 1024 * 1024;

// A MenuUrl pointing at this instance's own /media/menu-<id>.pdf path means it's a file
// the admin uploaded through OpenResto (vs. an external link they pasted). Used to decide
// which affordance to show: "Remove uploaded file" for served files, or the link input only.
export const isServedMenuFile = (url: string | null | undefined): boolean =>
  !!url && /^\/media\/menu-\d+\.pdf(\?|$)/.test(url);

// The server's bounds for the online booking limits (BookingLimitsHelper / BookingLimits), so
// a value it would refuse is named in the footer before the round-trip.
export const MAX_HORIZON_DAYS = 365;
export const MAX_NOTICE_MINUTES = 7 * 24 * 60;
export const MAX_PARTY_SIZE = 50;

/** A whole number typed into an optional limit field, null for blank, NaN for anything else. */
export function optionalInt(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  return /^\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN;
}

export const limitText = (value: number | null | undefined) => (value == null ? "" : String(value));

export type WeekHours = Record<number, DayHoursState>;

export function initialWeekHours(restaurant: RestaurantDto): WeekHours {
  const week: WeekHours = {};
  for (let day = 1; day <= 7; day++) {
    week[day] = dayHoursOf(restaurant, day);
  }
  return week;
}

/** One weekday's hours as the form holds them: a day served straight through has no periods. */
export function dayHoursOf(restaurant: RestaurantDto, day: number): DayHoursState {
  const periods = getPeriodsForDay(restaurant, day);
  if (periods[0].name === null) {
    const { open, close, lastBooking } = periods[0];
    return { open, close, lastBooking };
  }
  return hoursSpanning(periods.map((p) => ({ ...p, name: p.name ?? "" })));
}

/**
 * One day of the `openHours` payload. `lastBooking` is only sent when set: the server reads a
 * missing one as "up to close", which is also what null means, so the two never disagree.
 */
function dayEntry(day: number, hours: DayHoursState): DayHoursDto {
  if (hours.periods) {
    const periods = inOpeningOrder(hours.periods).map((p) => ({
      name: p.name.trim(),
      ...windowOf(p),
    }));
    return { day, ...windowOf(hoursSpanning(hours.periods)), periods };
  }
  return { day, ...windowOf(hours) };
}

function windowOf({ open, close, lastBooking }: Omit<DayHoursState, "periods">) {
  return lastBooking ? { open, close, lastBooking } : { open, close };
}

export function buildOpenHoursPayload(
  customHours: boolean,
  weekHours: WeekHours,
  uniform: DayHoursState
): DayHoursDto[] {
  const payload: DayHoursDto[] = [];
  for (let day = 1; day <= 7; day++) {
    payload.push(dayEntry(day, customHours ? weekHours[day] : uniform));
  }
  return payload;
}

export function weekHoursFromPayload(openHours: DayHoursDto[]): WeekHours {
  const restored: WeekHours = {};
  for (const entry of openHours) {
    restored[entry.day] = {
      open: entry.open,
      close: entry.close,
      lastBooking: entry.lastBooking ?? null,
      periods: entry.periods?.map((p) => ({ ...p, lastBooking: p.lastBooking ?? null })) ?? null,
    };
  }
  return restored;
}

export interface RestaurantValidationInput {
  name: string;
  menuUrl: string;
  phoneNumber: string;
  emailAddress: string;
  turnTimes: TurnTimeDto[];
  lastBookingWithinHours: boolean;
  /** Why the service periods can't be saved, or null. */
  periodsProblem: string | null;
  maxCoversPerSlot: number | null;
  maxBookingDaysAhead: number | null;
  minBookingNoticeMinutes: number | null;
  minOnlinePartySize: number | null;
  maxOnlinePartySize: number | null;
}

export interface SaveBlocker {
  tab: LocationTab;
  reason: string;
}

/**
 * Why the save is paused, or null when it can go. These mirror the backend's own validators
 * (UrlValidator, ContactFields): with no Save button to disable there is nothing to grey out,
 * so the reason is stated in the footer instead of the write being silently withheld. The whole
 * form is one save, so a bad value on one tab holds back edits on the others; `tab` says where.
 */
export function getRestaurantSaveBlocker(
  input: RestaurantValidationInput,
  t: TFunction
): SaveBlocker | null {
  if (!input.name.trim())
    return { tab: "details", reason: t("admin.settings.restaurantInfo.blockedNoName") };
  const trimmedMenuUrl = input.menuUrl.trim();
  if (
    trimmedMenuUrl &&
    !isServedMenuFile(trimmedMenuUrl) &&
    !isValidUrl(trimmedMenuUrl, WEB_SCHEMES)
  ) {
    return { tab: "details", reason: t("admin.settings.restaurantInfo.blockedInvalidMenuUrl") };
  }
  if (input.phoneNumber.trim().length > MAX_PHONE_LENGTH) {
    return {
      tab: "details",
      reason: t("admin.settings.restaurantInfo.blockedPhoneTooLong", { max: MAX_PHONE_LENGTH }),
    };
  }
  if (input.emailAddress.trim() && !isValidEmail(input.emailAddress.trim())) {
    return { tab: "details", reason: t("admin.settings.restaurantInfo.blockedInvalidEmail") };
  }
  if (hasDuplicateTurnTimes(input.turnTimes)) {
    return {
      tab: "bookings",
      reason: t("admin.settings.restaurantInfo.blockedDuplicateTurnTimes"),
    };
  }
  if (input.periodsProblem) return { tab: "hours", reason: input.periodsProblem };
  if (!input.lastBookingWithinHours) {
    return {
      tab: "hours",
      reason: t("admin.settings.restaurantInfo.blockedLastBookingOutsideHours"),
    };
  }
  if (
    input.maxCoversPerSlot !== null &&
    !(Number.isInteger(input.maxCoversPerSlot) && input.maxCoversPerSlot >= 1)
  ) {
    return { tab: "bookings", reason: t("admin.settings.restaurantInfo.blockedInvalidMaxCovers") };
  }
  if (
    input.maxBookingDaysAhead !== null &&
    !(Number.isInteger(input.maxBookingDaysAhead) && input.maxBookingDaysAhead <= MAX_HORIZON_DAYS)
  ) {
    return { tab: "bookings", reason: t("admin.settings.restaurantInfo.blockedInvalidHorizon") };
  }
  if (
    input.minBookingNoticeMinutes !== null &&
    !(
      Number.isInteger(input.minBookingNoticeMinutes) &&
      input.minBookingNoticeMinutes >= 1 &&
      input.minBookingNoticeMinutes <= MAX_NOTICE_MINUTES
    )
  ) {
    return { tab: "bookings", reason: t("admin.settings.restaurantInfo.blockedInvalidNotice") };
  }
  const minParty = input.minOnlinePartySize ?? 1;
  const maxParty = input.maxOnlinePartySize ?? MAX_PARTY_SIZE;
  if (
    !Number.isInteger(minParty) ||
    !Number.isInteger(maxParty) ||
    minParty < 1 ||
    maxParty > MAX_PARTY_SIZE ||
    minParty > maxParty
  ) {
    return { tab: "bookings", reason: t("admin.settings.restaurantInfo.blockedInvalidPartyRange") };
  }
  return null;
}

export function restaurantResultToPatch(result: RestaurantDto): Partial<RestaurantDto> {
  return {
    name: result.name,
    address: result.address,
    description: result.description,
    menuUrl: result.menuUrl,
    phoneNumber: result.phoneNumber,
    emailAddress: result.emailAddress,
    openTime: result.openTime,
    closeTime: result.closeTime,
    openHours: result.openHours,
    lastBookingTime: result.lastBookingTime,
    openDays: result.openDays,
    walkInOnly: result.walkInOnly,
    walkInDays: result.walkInDays,
    timezone: result.timezone,
    defaultBookingDurationMinutes: result.defaultBookingDurationMinutes,
    turnTimes: result.turnTimes,
    bookingSlotIntervalMinutes: result.bookingSlotIntervalMinutes,
    maxTableOversizeSeats: result.maxTableOversizeSeats,
    maxCoversPerSlot: result.maxCoversPerSlot,
    guestsChooseTable: result.guestsChooseTable,
    bookingRefFormat: result.bookingRefFormat,
    dateExceptions: result.dateExceptions,
    maxBookingDaysAhead: result.maxBookingDaysAhead,
    minBookingNoticeMinutes: result.minBookingNoticeMinutes,
    minOnlinePartySize: result.minOnlinePartySize,
    maxOnlinePartySize: result.maxOnlinePartySize,
    tags: result.tags,
  };
}
