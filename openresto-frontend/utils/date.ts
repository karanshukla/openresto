/**
 * Returns the current date and time components expressed in the given IANA timezone.
 * Safe fallback to user local time if the timezone is invalid.
 */
export function getNowInTimezone(timezone: string): {
  dateStr: string;
  hours: number;
  minutes: number;
} {
  const now = new Date();
  const tz = timezone || "UTC";
  try {
    // Locale pinned to en-CA (not the active display locale): formatToParts below relies on
    // en-CA's fixed YYYY-MM-DD part order and 24h hour to parse out date/time components.
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const parts = fmt.formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
    const h = parseInt(get("hour"), 10);
    return {
      dateStr: `${get("year")}-${get("month")}-${get("day")}`,
      hours: h === 24 ? 0 : h,
      minutes: parseInt(get("minute"), 10),
    };
  } catch {
    return {
      dateStr: now.toISOString().split("T")[0],
      hours: now.getHours(),
      minutes: now.getMinutes(),
    };
  }
}

/**
 * Formats the current time in the given IANA timezone as a human-readable string
 * e.g. "3:45 PM".
 */
export function formatCurrentTimeInTimezone(timezone: string): string {
  const now = new Date();
  const tz = timezone || "UTC";
  try {
    // Locale pinned to en-US: this renders the "currently X there" disambiguation hint next to
    // a stated IANA zone name (BookingForm), so it stays in one fixed, unambiguous 12h shape
    // rather than following the viewer's own locale.
    return new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(now);
  } catch {
    return new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(now);
  }
}

function wallClockUtcMs(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(new Date(utcMs));
  const get = (type: string) => parseInt(parts.find((p) => p.type === type)?.value ?? "0", 10);
  const hour = get("hour");
  return Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    hour === 24 ? 0 : hour,
    get("minute"),
    get("second")
  );
}

/**
 * Converts a local date and time string (e.g. "2026-04-18" and "15:00")
 * into a UTC ISO string, interpreted in the context of a specific timezone.
 *
 * Uses two-pass `Date.UTC` + `Intl.DateTimeFormat` offset refinement so neither the viewer's
 * own timezone nor DST transitions between UTC and local wall-clock time shift the result.
 *
 * @see [serviceDateTime.test.ts](../tests/utils/serviceDateTime.test.ts) — pins DST spring-forward
 * and fall-back round-trips in `America/New_York` and `Asia/Tokyo`.
 */
export function convertLocalToUtc(date: string, time: string, timezone: string): string {
  try {
    const [y, m, d] = date.split("-").map(Number);
    const [hh, mm] = time.split(":").map(Number);
    if (!y || !m || !d || Number.isNaN(hh) || Number.isNaN(mm)) {
      return new Date(`${date}T${time}:00`).toISOString();
    }
    const tz = timezone || "UTC";
    const desiredWallMs = Date.UTC(y, m - 1, d, hh, mm, 0);
    const initialOffset = wallClockUtcMs(desiredWallMs, tz) - desiredWallMs;
    const estimateUtcMs = desiredWallMs - initialOffset;
    const refinedOffset = wallClockUtcMs(estimateUtcMs, tz) - estimateUtcMs;
    return new Date(desiredWallMs - refinedOffset).toISOString();
  } catch {
    return new Date(`${date}T${time}:00`).toISOString();
  }
}

/**
 * Returns true when the viewer's device timezone matches the given IANA
 * timezone, e.g. to hide a "times shown in X" hint from local customers.
 * Resolves the device timezone via Intl; any failure resolves to false so
 * the hint stays visible (the safe default for an unknown comparison).
 */
export function isViewerInTimezone(timezone: string): boolean {
  if (!timezone) return false;
  try {
    const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return !!deviceTz && deviceTz === timezone;
  } catch {
    return false;
  }
}

/**
 * Checks if a UTC date string represents "today" in a specific timezone.
 */
export function isTodayInTimezone(utcDateStr: string, timezone: string): boolean {
  try {
    const date = new Date(utcDateStr);
    const tz = timezone || "UTC";

    // Locale pinned to en-US for the same reason as convertLocalToUtc: the output is re-parsed
    // by `new Date()`, so it must stay in a shape that constructor reliably understands.
    const nowInTz = new Date(new Date().toLocaleString("en-US", { timeZone: tz }));
    const dateInTz = new Date(date.toLocaleString("en-US", { timeZone: tz }));

    return (
      nowInTz.getFullYear() === dateInTz.getFullYear() &&
      nowInTz.getMonth() === dateInTz.getMonth() &&
      nowInTz.getDate() === dateInTz.getDate()
    );
  } catch {
    return false;
  }
}

/**
 * Minutes since local midnight for a UTC instant, expressed in the given IANA timezone. The
 * counterpart of {@link getNowInTimezone} for an arbitrary instant — a booking's `date` is UTC and
 * names no wall-clock time until it is resolved against the location it belongs to.
 *
 * @see [bookingTimeline.test.ts](../tests/utils/bookingTimeline.test.ts) — pins that a booking is
 * placed by the restaurant's wall clock rather than the admin browser's.
 */
export function minutesInTimezone(iso: string, timezone: string): number {
  const tz = timezone || "UTC";
  try {
    // Locale pinned to en-US: only `formatToParts`'s "hour"/"minute" part types are read below,
    // so the locale itself is irrelevant to the result — pinning avoids a locale that renders
    // the hour/minute parts in an unexpected order or script.
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(iso));
    const get = (type: string) => parseInt(parts.find((p) => p.type === type)?.value ?? "0", 10);
    return (get("hour") % 24) * 60 + get("minute");
  } catch {
    const d = new Date(iso);
    return d.getHours() * 60 + d.getMinutes();
  }
}
