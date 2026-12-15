import type { RestaurantDto } from "@/api/restaurants";
import { MINUTES_PER_DAY, MS_PER_DAY } from "@/utils/clockTime";
import { isoDate } from "@/utils/formatters";
import { getHoursForDate, isWithinServiceWindow } from "@/utils/openingHours";

export function todayDate() {
  return isoDate(new Date());
}

/** Rounds `date` up to the next 15-minute boundary, advancing the calendar day across midnight. */
export function roundUpDateToQuarterHour(date: Date): Date {
  const next = new Date(date.getTime());
  const min = next.getMinutes();
  const nextMin = min < 15 ? 15 : min < 30 ? 30 : min < 45 ? 45 : 60;
  next.setMinutes(nextMin, 0, 0);
  return next;
}

/** Rounds `date` up to the next 15-minute boundary as "HH:mm". */
export function roundUpToQuarterHour(date: Date): string {
  const next = roundUpDateToQuarterHour(date);
  return `${next.getHours().toString().padStart(2, "0")}:${next.getMinutes().toString().padStart(2, "0")}`;
}

/** Next bookable quarter-hour from `now` within `openTime`–`closeTime`, or one hour after opening. */
export function nextSlotFrom(now: Date, openTime = "09:00", closeTime = "22:00"): string {
  const open = openTime || "09:00";
  const close = closeTime || "22:00";
  const candidate = roundUpToQuarterHour(now);
  if (!isWithinServiceWindow(open, close, candidate)) {
    const [openH] = open.split(":").map(Number);
    return `${((openH + 1) % 24).toString().padStart(2, "0")}:00`;
  }
  return candidate;
}

export function pastTimeCutoffMinutes(serviceDate: string, now: Date): number | undefined {
  const [y, m, d] = serviceDate.split("-").map(Number);
  if (!y || !m || !d) return undefined;
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const serviceUtc = Date.UTC(y, m - 1, d);
  const dayDiff = Math.round((todayUtc - serviceUtc) / MS_PER_DAY);
  const cutoff = dayDiff * MINUTES_PER_DAY + now.getHours() * 60 + now.getMinutes();
  return cutoff > 0 ? cutoff : undefined;
}

export function initialTimeForDate(
  restaurant: Partial<RestaurantDto>,
  targetDate: string,
  now = new Date()
): string {
  const hours = getHoursForDate(restaurant, targetDate);
  if (targetDate < isoDate(now)) return hours.open || "12:00";
  return nextSlotFrom(now, hours.open, hours.close);
}
