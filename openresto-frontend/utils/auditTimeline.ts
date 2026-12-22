import type { TFunction } from "i18next";
import type { AdminAuditEntryDto } from "@/api/audit";
import { statusTone } from "@/utils/audit";
import { fmtDateString, isoDate } from "@/utils/formatters";

export interface AuditDay {
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  /** Entries shown as one row. Every run holds one entry except repeated sign-ins. */
  runs: AdminAuditEntryDto[][];
}

const SIGN_IN = "auth.login";

/** Failed attempts never fold: a burst of them is what a reviewer is looking for. */
const isRepeatSignIn = (previous: AdminAuditEntryDto, entry: AdminAuditEntryDto) =>
  previous.action === SIGN_IN &&
  entry.action === SIGN_IN &&
  statusTone(previous.statusCode) === "success" &&
  statusTone(entry.statusCode) === "success" &&
  previous.actorUserId === entry.actorUserId &&
  previous.actorEmail === entry.actorEmail;

/**
 * Splits a newest-first trail into the viewer's calendar days, folding back-to-back sign-ins by
 * one person into a single run.
 *
 * @see [auditTimeline.test.ts](../tests/utils/auditTimeline.test.ts): pins what does and does not
 * fold, and that no entry is dropped.
 */
export function toAuditDays(entries: AdminAuditEntryDto[]): AuditDay[] {
  const days: AuditDay[] = [];
  for (const entry of entries) {
    const date = isoDate(new Date(entry.occurredAt));
    let day = days.at(-1);
    if (day?.date !== date) {
      day = { date, runs: [] };
      days.push(day);
    }
    const run = day.runs.at(-1);
    if (run && isRepeatSignIn(run[0], entry)) run.push(entry);
    else day.runs.push([entry]);
  }
  return days;
}

/** "Today", "Yesterday", or the date. `date` is an `AuditDay.date`. */
export function auditDayLabel(date: string, t: TFunction, now = new Date()): string {
  if (date === isoDate(now)) return t("admin.activity.days.today");
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (date === isoDate(yesterday)) return t("admin.activity.days.yesterday");
  return fmtDateString(date);
}
