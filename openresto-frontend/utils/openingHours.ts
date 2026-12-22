import { DateExceptionDto, DayHoursDto } from "@/api/restaurants";
import { formatTimeMinutes, MINUTES_PER_DAY, parseTimeMinutes } from "@/utils/clockTime";
import { getDateException } from "@/utils/dateExceptions";
import { getActiveLocale } from "@/utils/locale";
import { getRestaurantDate, getRestaurantNow, parseDayOfWeek } from "@/utils/restaurantTime";

/**
 * Shared helpers for per-day opening hours. The API returns `openHours` as a
 * resolved 7-entry list (ISO day 1=Monday … 7=Sunday); anywhere it is missing
 * (older payloads, partial objects) we fall back to the restaurant-wide
 * openTime/closeTime pair.
 */

export interface HoursSource {
  openTime?: string | null;
  closeTime?: string | null;
  openHours?: DayHoursDto[] | null;
  openDays?: string | null;
  lastBookingTime?: string | null;
  dateExceptions?: DateExceptionDto[] | null;
}

const DEFAULT_OPEN = "09:00";
const DEFAULT_CLOSE = "22:00";

const START_OF_DAY = "00:00";
const END_OF_DAY = "23:45";

export function getHoursForDay(
  restaurant: HoursSource,
  isoDay: number
): { open: string; close: string } {
  const entry = restaurant.openHours?.find((h) => h.day === isoDay);
  return {
    open: entry?.open ?? restaurant.openTime ?? DEFAULT_OPEN,
    close: entry?.close ?? restaurant.closeTime ?? DEFAULT_CLOSE,
  };
}

/**
 * The latest start a guest may book online on `isoDay`: the day's own `lastBooking` when the
 * resolved week carries one, else the restaurant-wide `lastBookingTime`, else null, which means
 * bookings run up to closing time. Mirrors `OpeningHours.GetLastBookingForDay` on the server.
 *
 * @see [openingHours.test.ts](../tests/utils/openingHours.test.ts) — pins the day's own value
 * over the restaurant-wide one, and null when neither is set.
 */
export function getLastBookingForDay(restaurant: HoursSource, isoDay: number): string | null {
  const entry = restaurant.openHours?.find((h) => h.day === isoDay);
  return entry?.lastBooking || restaurant.lastBookingTime || null;
}

/**
 * The last booking time on a calendar date: a special-hours date carries only its own (null
 * meaning up to its close, since the weekly value was set for different hours); every other
 * date follows its weekday. Mirrors `ServiceWindowHelper.ScheduleFor` on the server.
 *
 * @see [openingHours.test.ts](../tests/utils/openingHours.test.ts) — pins that a special-hours
 * date without a cutoff drops the weekly one.
 */
export function getLastBookingForDate(restaurant: HoursSource, date: string): string | null {
  const exception = getDateException(restaurant, date);
  if (exception?.type === "specialHours") return exception.lastBooking || null;
  return getLastBookingForDay(restaurant, getIsoDayFromDateString(date));
}

/** One stretch of a day the location serves. `name` is null on a day served straight through. */
export interface ServicePeriod {
  name: string | null;
  open: string;
  close: string;
  lastBooking: string | null;
}

/**
 * The periods a calendar date runs, in order: always at least one. A special-hours date is one
 * unnamed window whatever its weekday is split into. Mirrors `ServiceWindowHelper.ScheduleFor`.
 *
 * @see [openingHours.test.ts](../tests/utils/openingHours.test.ts) — pins the periods of a split
 * day and that special hours replace them.
 */
export function getPeriodsForDate(restaurant: HoursSource, date: string): ServicePeriod[] {
  if (getDateException(restaurant, date)?.type === "specialHours") {
    const lastBooking = getLastBookingForDate(restaurant, date);
    return [{ name: null, ...getHoursForDate(restaurant, date), lastBooking }];
  }
  return getPeriodsForDay(restaurant, getIsoDayFromDateString(date));
}

/** The periods the weekly schedule runs on `isoDay`; see {@link getPeriodsForDate}. */
export function getPeriodsForDay(restaurant: HoursSource, isoDay: number): ServicePeriod[] {
  const periods = restaurant.openHours?.find((h) => h.day === isoDay)?.periods;
  if (periods?.length) {
    return periods.map((p) => ({ ...p, lastBooking: p.lastBooking || null }));
  }
  const lastBooking = getLastBookingForDay(restaurant, isoDay);
  return [{ name: null, ...getHoursForDay(restaurant, isoDay), lastBooking }];
}

/** A date's hours as guests read them, e.g. "12:00 – 14:30, 17:30 – 22:30". */
export function formatHoursForDate(restaurant: HoursSource, date: string): string {
  return getPeriodsForDate(restaurant, date)
    .map((p) => `${p.open} – ${p.close}`)
    .join(", ");
}

/**
 * Whether `time` is a moment a service running `open` to `close` is serving: opening inclusive,
 * closing exclusive, the two equal meaning all day, and a close before the open wrapping past
 * midnight. The server's `ServiceWindowHelper.CoversTimeOfDay`, mirrored so the form can state
 * why a save is withheld before the round-trip.
 *
 * @see [openingHours.test.ts](../tests/utils/openingHours.test.ts) — pins the closing time as
 * outside and the wrap of an overnight window.
 */
export function isWithinServiceWindow(open: string, close: string, time: string): boolean {
  const o = parseTimeMinutes(open);
  const c = parseTimeMinutes(close);
  const t = parseTimeMinutes(time);
  if (o === c) return true;
  return c < o ? t >= o || t < c : t >= o && t < c;
}

const timesBetween = (from: number, to: number): string[] => {
  const times: string[] = [];
  for (let m = from; m <= to; m += 15) {
    times.push(formatTimeMinutes(m));
  }
  return times;
};

/**
 * Every quarter-hour a last booking time may be set to for a service running `open` to `close`:
 * from the opening up to a quarter before close, running on past midnight when the window does.
 *
 * @see [openingHours.test.ts](../tests/utils/openingHours.test.ts) — pins that the closing time
 * itself is never offered and that an overnight window continues into the next morning.
 */
export function lastBookingOptions(open: string, close: string): string[] {
  const o = parseTimeMinutes(open);
  const c = parseTimeMinutes(close);
  if (o === c) return timesBetween(0, parseTimeMinutes(END_OF_DAY));
  if (c > o) return timesBetween(o, c - 15);
  return [...timesBetween(o, parseTimeMinutes(END_OF_DAY)), ...timesBetween(0, c - 15)];
}

/**
 * The bounds a booking time picker runs between for one service's hours. Equal open and close
 * times denote a 24-hour service (expanded to all 96 quarter-hours); a close before the open
 * runs past midnight and is preserved so `TimePicker` wraps through 00:00 into the closing hour.
 * A valid `lastBooking` inside the service window caps `max`, whether before or after midnight.
 *
 * @see [openingHours.test.ts](../tests/utils/openingHours.test.ts) — pins overnight bounds,
 * before- and after-midnight last-booking caps, and 24-hour expansion.
 */
export function bookingTimePickerBounds(hours: {
  open: string;
  close: string;
  lastBooking: string | null;
}): { min: string; max: string } {
  const open = hours.open || DEFAULT_OPEN;
  const close = hours.close || DEFAULT_CLOSE;
  if (hours.lastBooking && isWithinServiceWindow(open, close, hours.lastBooking)) {
    return { min: open, max: hours.lastBooking };
  }
  if (open === close) {
    return { min: START_OF_DAY, max: END_OF_DAY };
  }
  return { min: open, max: close };
}

/**
 * The ranges of start times a guest may pick from on a day split into periods. Without a last
 * booking time a period's range stops a quarter-hour before it closes, since no sitting starts
 * at closing time.
 *
 * @see [openingHours.test.ts](../tests/utils/openingHours.test.ts) — pins that the range stops
 * at the cutoff, or before the close without one.
 */
export function bookingTimeWindows(periods: ServicePeriod[]): { min: string; max: string }[] {
  return periods.map(({ open, close, lastBooking }) => ({
    min: open,
    max:
      lastBooking ??
      formatTimeMinutes((parseTimeMinutes(close) - 15 + MINUTES_PER_DAY) % MINUTES_PER_DAY),
  }));
}

/**
 * Minutes since `00:00` on the service's opening date for a slot at `time`.
 *
 * Slots earlier on the clock than `serviceStartTime` are shifted by 24 hours
 * to the next calendar day.
 *
 * @see [openingHours.test.ts](../tests/utils/openingHours.test.ts) — pins that an after-midnight
 * slot is ordered after 23:45 rather than before opening.
 */
export function bookingSlotToServiceDayMinutes(time: string, serviceStartTime: string): number {
  const slotMins = parseTimeMinutes(time);
  const startMins = parseTimeMinutes(serviceStartTime);
  return slotMins < startMins ? slotMins + MINUTES_PER_DAY : slotMins;
}

export function getIsoDayFromDateString(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const jsDay = new Date(y, (m || 1) - 1, d || 1).getDay();
  return jsDay === 0 ? 7 : jsDay;
}

/**
 * The hours on a calendar date: a special-hours date's own, otherwise its weekday's.
 *
 * @see [openingHours.test.ts](../tests/utils/openingHours.test.ts) — pins that special hours
 * replace the weekday's and that the next day falls back to the week.
 */
export function getHoursForDate(
  restaurant: HoursSource,
  date: string
): { open: string; close: string } {
  const exception = getDateException(restaurant, date);
  if (exception?.type === "specialHours" && exception.open && exception.close) {
    return { open: exception.open, close: exception.close };
  }
  return getHoursForDay(restaurant, getIsoDayFromDateString(date));
}

/**
 * Whether the location runs a service on a calendar date: a closed date is shut whatever the
 * week says, a special-hours date is open whatever the week says, and any other date follows
 * the weekly open days. The guest surface asks this instead of `openDays.includes(isoDay)`
 * wherever a specific date is in hand, so a bank holiday reads as closed before the server has
 * to say so.
 *
 * `openDays` is taken from the caller when it has already resolved the week, because the two
 * parsers in this codebase disagree on the empty string (see {@link getNextOpening}); left out,
 * the week is read the way the server reads it: day names and numbers alike, and an empty list
 * meaning every day.
 *
 * @see [openingHours.test.ts](../tests/utils/openingHours.test.ts) — pins a closed date on an
 * open weekday and special hours on a closed weekday.
 */
export function isOpenOnDate(restaurant: HoursSource, date: string, openDays?: number[]): boolean {
  const exception = getDateException(restaurant, date);
  if (exception?.type === "closed") return false;
  if (exception?.type === "specialHours") return true;
  const isoDay = getIsoDayFromDateString(date);
  if (openDays) return openDays.includes(isoDay);
  const week = weeklyOpenDays(restaurant.openDays);
  return week.length === 0 || week.includes(isoDay);
}

/**
 * Whether the location is serving right now, judged in its own timezone the way the server's
 * `IsServingAt` judges it: today's service, or yesterday's if it runs past midnight. Equal open
 * and close times mean all day. Each day is read as a date, so date exceptions apply.
 *
 * @see [openingHours.test.ts](../tests/utils/openingHours.test.ts) — pins that a location is
 * closed in the gap between two periods.
 */
export function isOpenNow(restaurant: HoursSource & { timezone?: string | null }): boolean {
  return getCurrentPeriod(restaurant) !== null;
}

/** The period being served right now, or null when the location is shut; see {@link isOpenNow}. */
export function getCurrentPeriod(
  restaurant: HoursSource & { timezone?: string | null }
): ServicePeriod | null {
  const timezone = restaurant.timezone || "UTC";
  const { totalMins } = getRestaurantNow(timezone);
  const today = getRestaurantDate(timezone);
  if (isOpenOnDate(restaurant, today)) {
    const current = getPeriodsForDate(restaurant, today).find((p) => {
      const open = parseTimeMinutes(p.open);
      const close = parseTimeMinutes(p.close);
      // Hours that don't parse say nothing about being shut, so the location reads as open.
      if (isNaN(open) || isNaN(close) || open === close) return true;
      // A service running past midnight has no end today.
      return totalMins >= open && (close < open || totalMins < close);
    });
    if (current) return current;
  }

  const yesterday = new Date(`${today}T00:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const prev = yesterday.toISOString().slice(0, 10);
  if (!isOpenOnDate(restaurant, prev)) return null;
  return (
    getPeriodsForDate(restaurant, prev).find((p) => {
      const close = parseTimeMinutes(p.close);
      return close < parseTimeMinutes(p.open) && totalMins < close;
    }) ?? null
  );
}

/** The weekly open days as the server reads them: names or numbers, anything else dropped. */
function weeklyOpenDays(openDays?: string | null): number[] {
  return (openDays ?? "")
    .split(",")
    .map((d) => parseDayOfWeek(d.trim()))
    .filter((d) => d > 0);
}

export function parseOpenDays(openDays?: string | null): number[] {
  if (!openDays) return [1, 2, 3, 4, 5, 6, 7];
  const days = openDays
    .split(",")
    .map((d) => parseInt(d.trim(), 10))
    .filter((d) => d >= 1 && d <= 7);
  return days.length > 0 ? days : [1, 2, 3, 4, 5, 6, 7];
}

function samePeriods(a: DayHoursDto["periods"], b: DayHoursDto["periods"]): boolean {
  const key = (periods: DayHoursDto["periods"]) =>
    JSON.stringify((periods ?? []).map((p) => [p.name, p.open, p.close, p.lastBooking ?? null]));
  return key(a) === key(b);
}

export function hasCustomHours(restaurant: HoursSource): boolean {
  const hours = restaurant.openHours;
  if (!hours || hours.length === 0) return false;
  return hours.some(
    (h) =>
      h.open !== hours[0].open ||
      h.close !== hours[0].close ||
      (h.lastBooking ?? null) !== (hours[0].lastBooking ?? null) ||
      !samePeriods(h.periods, hours[0].periods)
  );
}

export function isoDayShortName(isoDay: number): string {
  if (!Number.isInteger(isoDay) || isoDay < 1 || isoDay > 7) return "";
  return new Intl.DateTimeFormat(getActiveLocale() ?? "en", {
    weekday: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(2026, 0, 4 + isoDay)));
}

/**
 * The next day the location opens, searching forward from (and excluding) `fromIsoDay`.
 * Returns null when the location is closed every day.
 *
 * `openDays` is passed in rather than parsed from the restaurant because the two parsers
 * in this codebase disagree on the empty string — {@link parseOpenDays} reads it as
 * "every day", `getOpenDaysList` as "no days". Taking the caller's already-resolved list
 * guarantees this answer agrees with whatever decided the location was closed.
 */
export function getNextOpening(
  restaurant: HoursSource,
  fromIsoDay: number,
  openDays: number[]
): { isoDay: number; open: string } | null {
  for (let step = 1; step <= 7; step++) {
    const isoDay = ((fromIsoDay - 1 + step) % 7) + 1;
    if (openDays.includes(isoDay)) {
      return { isoDay, open: getHoursForDay(restaurant, isoDay).open };
    }
  }
  return null;
}

/**
 * Short human summary of a restaurant's hours: the single range when uniform,
 * or the hours for the requested day plus a "varies" hint otherwise.
 */
export function summarizeHours(restaurant: HoursSource, isoDay?: number): string {
  if (!hasCustomHours(restaurant)) {
    const { open, close } = getHoursForDay(restaurant, 1);
    return `${open}–${close}`;
  }
  if (isoDay) {
    const { open, close } = getHoursForDay(restaurant, isoDay);
    return `${open}–${close} today`;
  }
  return "Varies by day";
}
