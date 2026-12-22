import i18n from "@/i18n";
import type { AdminAuditEntryDto } from "@/api/audit";
import { auditDayLabel, toAuditDays } from "@/utils/auditTimeline";

const t = i18n.getFixedT("en");
let nextId = 1;
const entry = (over: Partial<AdminAuditEntryDto> = {}): AdminAuditEntryDto => ({
  id: nextId++,
  occurredAt: new Date(2026, 11, 22, 14).toISOString(),
  actorUserId: 1,
  actorEmail: "owner@test.com",
  actorDisplayName: null,
  actorRole: "Owner",
  action: "auth.login",
  targetType: null,
  targetId: null,
  targetLabel: null,
  restaurantId: null,
  summary: "Signed in",
  changes: [],
  httpMethod: "POST",
  path: "/api/admin/auth/login",
  statusCode: 200,
  ipAddress: null,
  userAgent: null,
  ...over,
});
const runLengths = (entries: AdminAuditEntryDto[]) =>
  toAuditDays(entries).map((day) => day.runs.map((run) => run.length));

describe("toAuditDays", () => {
  it("folds back-to-back sign-ins by one person", () => {
    expect(runLengths([entry(), entry(), entry()])).toEqual([[3]]);
  });

  it("starts a new run when something else happened in between", () => {
    expect(runLengths([entry(), entry({ action: "booking.create" }), entry()])).toEqual([
      [1, 1, 1],
    ]);
  });

  it("keeps two people's sign-ins apart", () => {
    const other = { actorUserId: 2, actorEmail: "sam@test.com" };
    expect(runLengths([entry(), entry(other)])).toEqual([[1, 1]]);
  });

  it("never folds failed sign-ins", () => {
    const failed = { action: "auth.login_failed", statusCode: 401 };
    expect(runLengths([entry(failed), entry(failed)])).toEqual([[1, 1]]);
  });

  it("never folds a refused sign-in into a successful one", () => {
    expect(runLengths([entry(), entry({ statusCode: 403 })])).toEqual([[1, 1]]);
  });

  it("never folds other repeated actions", () => {
    const update = { action: "restaurant.update" };
    expect(runLengths([entry(update), entry(update)])).toEqual([[1, 1]]);
  });

  it("splits at local midnight, sign-ins included", () => {
    const beforeMidnight = new Date(2026, 11, 21, 23, 59).toISOString();
    const afterMidnight = new Date(2026, 11, 22, 0, 1).toISOString();
    const days = toAuditDays([
      entry({ occurredAt: afterMidnight }),
      entry({ occurredAt: beforeMidnight }),
    ]);
    expect(days.map((day) => day.date)).toEqual(["2026-12-22", "2026-12-21"]);
  });

  it("keeps every entry, in order", () => {
    const entries = [entry(), entry(), entry({ action: "booking.create" }), entry()];
    expect(toAuditDays(entries).flatMap((day) => day.runs.flat())).toEqual(entries);
  });

  it("has no days for an empty trail", () => {
    expect(toAuditDays([])).toEqual([]);
  });
});

describe("auditDayLabel", () => {
  const now = new Date(2027, 0, 1, 9);

  it("names today and yesterday, across a year end", () => {
    expect(auditDayLabel("2027-01-01", t, now)).toBe("Today");
    expect(auditDayLabel("2026-12-31", t, now)).toBe("Yesterday");
  });

  it("dates anything older", () => {
    expect(auditDayLabel("2026-12-30", t, now)).toBe("Wed, Dec 30");
  });
});
