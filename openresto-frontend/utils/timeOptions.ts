import { formatTimeMinutes, MINUTES_PER_DAY, parseTimeMinutes } from "@/utils/clockTime";

/**
 * Time-of-day options between `minTime` and `maxTime` (inclusive) at `intervalMinutes` steps
 * (15 by default), "HH:mm" format. When `maxTime` is earlier than `minTime` (an overnight
 * service such as 15:00–02:00), the range wraps past midnight through 23:45 and continues from
 * 00:00 up to `maxTime`.
 *
 * @see [timeOptions.test.ts](../tests/utils/timeOptions.test.ts) — pins normal ranges,
 * single-slot equal bounds, and overnight wrap past midnight.
 */
export function generateTimeOptions(
  minTime = "09:00",
  maxTime = "22:00",
  intervalMinutes = 15
): { label: string; value: string }[] {
  const options: { label: string; value: string }[] = [];
  const start = parseTimeMinutes(minTime);
  const rawEnd = parseTimeMinutes(maxTime);
  if (Number.isNaN(start) || Number.isNaN(rawEnd)) return options;
  const step = intervalMinutes > 0 ? intervalMinutes : 15;

  const end = rawEnd < start ? rawEnd + MINUTES_PER_DAY : rawEnd;

  for (let m = start; m <= end; m += step) {
    const time = formatTimeMinutes(m);
    options.push({ label: time, value: time });
  }
  return options;
}
