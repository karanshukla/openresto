import { fmtPauseEnd, minutesUntil, msUntilPauseEnds, runningPause } from "@/utils/service";
import { fmtDateTimeInZone, fmtTimeInZone } from "@/utils/formatters";

const NOW = new Date("2026-11-05T19:00:00Z").getTime();
const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();

describe("service", () => {
  beforeEach(() => jest.spyOn(Date, "now").mockReturnValue(NOW));
  afterEach(() => jest.restoreAllMocks());

  it("treats a pause as running until the minute it ends", () => {
    expect(runningPause(at(1))).toBe(at(1));
    expect(runningPause(at(0))).toBeUndefined();
    expect(runningPause(null)).toBeUndefined();
  });

  it("rounds the minutes left up", () => {
    expect(minutesUntil(new Date(NOW + 60_001).toISOString())).toBe(2);
    expect(minutesUntil(at(60))).toBe(60);
  });

  it("caps the wait at what a timer can hold", () => {
    expect(msUntilPauseEnds(at(1))).toBe(60_000);
    expect(msUntilPauseEnds(at(60 * 24 * 60))).toBe(2 ** 31 - 1);
  });

  it("names the date only once the pause ends a day or more away", () => {
    expect(fmtPauseEnd(at(24 * 60 - 1), "Europe/Paris")).toBe(
      fmtTimeInZone(at(24 * 60 - 1), "Europe/Paris")
    );
    expect(fmtPauseEnd(at(24 * 60))).toBe(fmtDateTimeInZone(at(24 * 60), "UTC"));
  });
});
