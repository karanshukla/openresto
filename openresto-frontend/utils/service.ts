import { fmtDateTimeInZone, fmtTimeInZone } from "./formatters";

export const PAUSE_STEP_MINUTES = 60;

const DAY_MS = 24 * 60 * 60 * 1000;

/** `setTimeout` fires at once for a delay over a signed 32-bit integer. */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/** The pause's end while it is still running, else undefined. */
export function runningPause(pausedUntil: string | null | undefined): string | undefined {
  return pausedUntil && new Date(pausedUntil).getTime() > Date.now() ? pausedUntil : undefined;
}

/** Whole minutes left, rounded up so a pause put back never ends early. */
export function minutesUntil(iso: string): number {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 60_000);
}

export function msUntilPauseEnds(iso: string): number {
  return Math.min(new Date(iso).getTime() - Date.now(), MAX_TIMEOUT_MS);
}

/**
 * When a pause lifts, on the location's clock. The date joins in once it is a day or more away.
 *
 * @see [service.test.ts](../tests/utils/service.test.ts) — pins both sides of that day.
 */
export function fmtPauseEnd(iso: string, timezone = "UTC"): string {
  return new Date(iso).getTime() - Date.now() >= DAY_MS
    ? fmtDateTimeInZone(iso, timezone)
    : fmtTimeInZone(iso, timezone);
}
