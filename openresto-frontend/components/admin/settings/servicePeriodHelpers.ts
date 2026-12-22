import type { TFunction } from "i18next";
import { formatTimeMinutes, MINUTES_PER_DAY, parseTimeMinutes } from "@/utils/clockTime";
import { isWithinServiceWindow } from "@/utils/openingHours";
import { DEFAULT_PERIOD_NAMES } from "@/utils/servicePeriods";

export interface PeriodState {
  name: string;
  open: string;
  close: string;
  /** Null means bookings run up to `close`. */
  lastBooking: string | null;
}

/** The hours a day has whether or not it is split: with periods they span all of them. */
export interface DayHoursState {
  open: string;
  close: string;
  lastBooking: string | null;
  periods?: PeriodState[] | null;
}

// Mirrors OpeningHoursHelper on the server.
export const MAX_PERIODS_PER_DAY = 6;
export const MAX_PERIOD_NAME_LENGTH = 30;

const LUNCH = { open: "12:00", close: "14:30" };
const DINNER = { open: "17:30", close: "22:30" };

/**
 * Lunch and Dinner for a day that has been one window. The day's own opening and closing are
 * kept where they leave room for both, so splitting only takes out the afternoon.
 *
 * @see [servicePeriodHelpers.test.ts](../../../tests/components/admin/settings/servicePeriodHelpers.test.ts)
 * — pins the day's own edges being kept, and the stock hours for a day that is too short.
 */
export function splitIntoPeriods({ open, close, lastBooking }: DayHoursState): PeriodState[] {
  const [lunchName, dinnerName] = DEFAULT_PERIOD_NAMES;
  const spansBoth = open < LUNCH.close && open !== close && (close > DINNER.open || close < open);
  const lunch = { ...LUNCH, open: spansBoth ? open : LUNCH.open };
  const dinner = { ...DINNER, close: spansBoth ? close : DINNER.close };
  const keepsCutoff =
    spansBoth && !!lastBooking && isWithinServiceWindow(dinner.open, dinner.close, lastBooking);
  return [
    { name: lunchName, ...lunch, lastBooking: null },
    { name: dinnerName, ...dinner, lastBooking: keepsCutoff ? lastBooking : null },
  ];
}

/** An hour starting where the latest period ends, for the admin to rename and move. */
export function nextPeriod(periods: PeriodState[], baseName: string): PeriodState {
  const open = inOpeningOrder(periods)[periods.length - 1].close;
  const taken = periods.map((p) => p.name.trim().toLowerCase());
  let name = baseName;
  for (let n = 2; taken.includes(name.toLowerCase()); n++) name = `${baseName} ${n}`;
  const close = formatTimeMinutes((parseTimeMinutes(open) + 60) % MINUTES_PER_DAY);
  return { name, open, close, lastBooking: null };
}

/** The order the server stores them in. Sending any other would read back as an unsaved change. */
export function inOpeningOrder(periods: PeriodState[]): PeriodState[] {
  return [...periods].sort((a, b) => a.open.localeCompare(b.open));
}

/** The day's state for a set of periods, its own hours spanning them. */
export function hoursSpanning(periods: PeriodState[]): DayHoursState {
  const ordered = inOpeningOrder(periods);
  const last = ordered[ordered.length - 1];
  return { open: ordered[0].open, close: last.close, lastBooking: last.lastBooking, periods };
}

/**
 * Why the server would refuse these periods, in its own words, or null when it would take them.
 *
 * @see [servicePeriodHelpers.test.ts](../../../tests/components/admin/settings/servicePeriodHelpers.test.ts)
 * — pins each refusal, and that touching periods and a late close are accepted.
 */
export function periodsProblem(periods: PeriodState[], t: TFunction): string | null {
  const ordered = inOpeningOrder(periods);
  const seen = new Set<string>();
  for (const { name } of ordered) {
    const key = name.trim().toLowerCase();
    if (!key) {
      return t("errors.restaurant.period_name_invalid", { max: MAX_PERIOD_NAME_LENGTH });
    }
    if (seen.has(key)) return t("errors.restaurant.period_name_duplicate", { name: name.trim() });
    seen.add(key);
  }

  const overlap = (a: PeriodState, b: PeriodState) =>
    t("errors.restaurant.periods_overlap", { first: a.name.trim(), second: b.name.trim() });
  for (let i = 0; i < ordered.length - 1; i++) {
    const { open, close } = ordered[i];
    if (close <= open || close > ordered[i + 1].open) return overlap(ordered[i], ordered[i + 1]);
  }
  const first = ordered[0];
  const last = ordered[ordered.length - 1];
  if (ordered.length > 1 && last.close <= last.open && last.close >= first.open) {
    return overlap(last, first);
  }
  return null;
}

/** Whether each period's last booking time, or the day's own without any, is inside its hours. */
export function lastBookingsWithinHours(hours: DayHoursState): boolean {
  return (hours.periods ?? [hours]).every(
    ({ open, close, lastBooking }) =>
      !lastBooking || isWithinServiceWindow(open, close, lastBooking)
  );
}
