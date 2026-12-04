import { parseTimeMinutes } from "@/utils/clockTime";
import { convertLocalToUtc } from "@/utils/date";
import { isoDate } from "@/utils/formatters";
import { getHoursForDate, isOpenOnDate, type HoursSource } from "@/utils/openingHours";

const shiftCalendarDate = (dateStr: string, deltaDays: number): string => {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().split("T")[0];
};

function wallClockInTimezone(date: Date, timezone: string): { calendarDate: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const rawHour = parseInt(get("hour"), 10);
  const hour = String(rawHour === 24 ? 0 : rawHour).padStart(2, "0");
  return {
    calendarDate: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${hour}:${get("minute")}`,
  };
}

function localWallClock(date: Date): { calendarDate: string; time: string } {
  return {
    calendarDate: isoDate(date),
    time: `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`,
  };
}

function toInstant(calendarDate: string, time: string, timezone?: string): Date {
  if (timezone) {
    return new Date(convertLocalToUtc(calendarDate, time, timezone));
  }
  return new Date(`${calendarDate}T${time}:00`);
}

/**
 * Bridges the backend's canonical `Date` instant and the frontend's Service Date model
 * (`serviceDate` + `time`) using the restaurant's `HoursSource` (and optional IANA `timezone`).
 *
 * Only the canonical `Date`, `HoursSource`, and optional `timezone` are stored; `serviceDate`,
 * `calendarDate`, `time`, and `isNextDay` are all derived from them so they can never drift.
 *
 * Example: for a Friday 15:00–02:00 service, Saturday 00:30 loads via `fromDate` as
 * `serviceDate = "2026-11-27"`, `time = "00:30"`, `calendarDate = "2026-11-28"`,
 * `isNextDay = true`, and serializes back to Saturday 00:30 via `toDate()` / `toUtcIso()`.
 *
 * @see [serviceDateTime.test.ts](../tests/utils/serviceDateTime.test.ts) — pins forward
 * resolution, reverse mapping from backend instants, mixed weekday schedules, and round-trips.
 */
export class ServiceDateTime {
  private readonly instant: Date;
  private readonly hours: HoursSource;
  private readonly timezone?: string;

  private constructor(instant: Date, hours: HoursSource, timezone?: string) {
    this.instant = new Date(instant.getTime());
    this.hours = hours;
    this.timezone = timezone;
  }

  /** Wrap a backend `Date` or ISO timestamp with the restaurant's hours (and optional timezone). */
  static fromDate(input: Date | string, hours: HoursSource, timezone?: string): ServiceDateTime {
    const instant = typeof input === "string" ? new Date(input) : input;
    return new ServiceDateTime(instant, hours, timezone);
  }

  /** Build from a wall-clock `calendarDate` ("YYYY-MM-DD") + `time` ("HH:mm"). */
  static fromCalendar(
    calendarDate: string,
    time: string,
    hours: HoursSource,
    timezone?: string
  ): ServiceDateTime {
    return new ServiceDateTime(toInstant(calendarDate, time, timezone), hours, timezone);
  }

  /** Build from frontend picker values (`serviceDate` + `time`), rolling the underlying `Date`
   * onto the next calendar day when the service closes after midnight and `time` falls in the
   * post-midnight tail. */
  static fromService(
    serviceDate: string,
    time: string,
    hours: HoursSource,
    timezone?: string
  ): ServiceDateTime {
    const dayHours = getHoursForDate(hours, serviceDate);
    const open = parseTimeMinutes(dayHours.open);
    const close = parseTimeMinutes(dayHours.close);
    const t = parseTimeMinutes(time);
    const calendarDate =
      !Number.isNaN(open) && !Number.isNaN(close) && !Number.isNaN(t) && close < open && t <= close
        ? shiftCalendarDate(serviceDate, 1)
        : serviceDate;
    return new ServiceDateTime(toInstant(calendarDate, time, timezone), hours, timezone);
  }

  private get wallClock(): { calendarDate: string; time: string } {
    return this.timezone
      ? wallClockInTimezone(this.instant, this.timezone)
      : localWallClock(this.instant);
  }

  /** Actual calendar date the sitting lands on ("YYYY-MM-DD"). */
  get calendarDate(): string {
    return this.wallClock.calendarDate;
  }

  /** Wall-clock time shown in the frontend TimePicker ("HH:mm"). */
  get time(): string {
    return this.wallClock.time;
  }

  /** Service opening date shown in the frontend DatePicker ("YYYY-MM-DD"). When `time` falls
   * outside `calendarDate`'s own service and inside the previous day's overnight tail, resolves
   * to the previous day. */
  get serviceDate(): string {
    const { calendarDate, time } = this.wallClock;
    const t = parseTimeMinutes(time);
    if (Number.isNaN(t)) return calendarDate;

    if (isOpenOnDate(this.hours, calendarDate)) {
      const sameDay = getHoursForDate(this.hours, calendarDate);
      const sameOpen = parseTimeMinutes(sameDay.open);
      const sameClose = parseTimeMinutes(sameDay.close);
      if (
        sameOpen === sameClose ||
        (sameClose > sameOpen && t >= sameOpen && t <= sameClose) ||
        (sameClose < sameOpen && t >= sameOpen)
      ) {
        return calendarDate;
      }
    }

    const prevDate = shiftCalendarDate(calendarDate, -1);
    if (isOpenOnDate(this.hours, prevDate)) {
      const prevHours = getHoursForDate(this.hours, prevDate);
      const prevOpen = parseTimeMinutes(prevHours.open);
      const prevClose = parseTimeMinutes(prevHours.close);
      if (
        !Number.isNaN(prevOpen) &&
        !Number.isNaN(prevClose) &&
        prevClose < prevOpen &&
        t <= prevClose
      ) {
        return prevDate;
      }
    }

    return calendarDate;
  }

  /** True when `time` falls in the after-midnight tail (`calendarDate !== serviceDate`). */
  get isNextDay(): boolean {
    return this.calendarDate !== this.serviceDate;
  }

  /** Return a new `ServiceDateTime` with a different `serviceDate`. */
  withServiceDate(serviceDate: string): ServiceDateTime {
    return ServiceDateTime.fromService(serviceDate, this.time, this.hours, this.timezone);
  }

  /** Return a new `ServiceDateTime` with a different `time`. */
  withTime(time: string): ServiceDateTime {
    return ServiceDateTime.fromService(this.serviceDate, time, this.hours, this.timezone);
  }

  /** Return a new `ServiceDateTime` keeping the same backend instant under different hours. */
  withHours(hours: HoursSource): ServiceDateTime {
    return new ServiceDateTime(this.instant, hours, this.timezone);
  }

  /** Defensive copy of the underlying `Date` instant for backend models. */
  toDate(): Date {
    return new Date(this.instant.getTime());
  }

  /** Naive ISO string (`YYYY-MM-DDTHH:mm:00`) interpreted in the restaurant's timezone by the API. */
  toNaiveIso(): string {
    const { calendarDate, time } = this.wallClock;
    return `${calendarDate}T${time}:00`;
  }

  /** Canonical UTC ISO string for API persistence. */
  toUtcIso(): string {
    return this.instant.toISOString();
  }
}
