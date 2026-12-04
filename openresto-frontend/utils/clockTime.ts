export const MINUTES_PER_HOUR = 60;
export const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;
export const MS_PER_DAY = MINUTES_PER_DAY * 60 * 1000;

/** Parses an "HH:mm" wall-clock string into minutes since midnight (`NaN` if unparseable). */
export function parseTimeMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * MINUTES_PER_HOUR + m;
}

/** Formats minutes since midnight as "HH:mm", wrapping negative or >= 24h values onto the 24h clock. */
export function formatTimeMinutes(minutes: number): string {
  const wrapped = ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hh = Math.floor(wrapped / MINUTES_PER_HOUR);
  const mm = wrapped % MINUTES_PER_HOUR;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}
