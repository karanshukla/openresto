import i18n from "@/i18n";
import {
  buildOpenHoursPayload,
  dayHoursOf,
  weekHoursFromPayload,
} from "@/components/admin/settings/restaurantInfoHelpers";
import {
  hoursSpanning,
  lastBookingsWithinHours,
  nextPeriod,
  periodsProblem,
  splitIntoPeriods,
} from "@/components/admin/settings/servicePeriodHelpers";
import type { RestaurantDto } from "@/api/restaurants";

const period = (name: string, open: string, close: string, lastBooking: string | null = null) => ({
  name,
  open,
  close,
  lastBooking,
});

describe("splitIntoPeriods", () => {
  it("keeps the day's own opening, closing and last booking", () => {
    expect(splitIntoPeriods({ open: "11:00", close: "23:00", lastBooking: "21:30" })).toEqual([
      period("Lunch", "11:00", "14:30"),
      period("Dinner", "17:30", "23:00", "21:30"),
    ]);
  });

  it("keeps a close after midnight", () => {
    const [, dinner] = splitIntoPeriods({ open: "11:00", close: "01:00", lastBooking: null });
    expect(dinner.close).toBe("01:00");
  });

  it.each([
    ["09:00", "16:00"],
    ["18:00", "23:00"],
    ["00:00", "00:00"],
  ])("uses the stock hours for %s to %s, which has no room for both", (open, close) => {
    expect(splitIntoPeriods({ open, close, lastBooking: null })).toEqual([
      period("Lunch", "12:00", "14:30"),
      period("Dinner", "17:30", "22:30"),
    ]);
  });
});

describe("nextPeriod", () => {
  it("numbers the name when it is taken", () => {
    const added = nextPeriod([period("Period", "20:00", "23:30")], "Period");
    expect(added).toEqual(period("Period 2", "23:30", "00:30"));
  });
});

describe("periodsProblem", () => {
  const t = i18n.getFixedT("en");

  it("accepts periods that touch, in any order, with the last past midnight", () => {
    expect(
      periodsProblem([period("Dinner", "17:00", "01:00"), period("Lunch", "12:00", "17:00")], t)
    ).toBeNull();
  });

  it.each([
    ["overlap", period("Lunch", "12:00", "18:00"), /overlap/],
    ["running past midnight into the next", period("Lunch", "12:00", "02:00"), /overlap/],
    ["the same name", period("dinner", "12:00", "14:00"), /both called/],
    ["a blank name", period("  ", "12:00", "14:00"), /needs a name/],
  ])("refuses %s", (_why, first, message) => {
    expect(periodsProblem([first, period("Dinner", "17:30", "22:00")], t)).toMatch(message);
  });

  it("refuses a last period that runs into the next day's first", () => {
    expect(
      periodsProblem([period("Lunch", "12:00", "14:00"), period("Dinner", "17:30", "12:00")], t)
    ).toMatch(/overlap/);
  });
});

describe("lastBookingsWithinHours", () => {
  it("judges each period's cutoff against its own hours", () => {
    const hours = (cutoff: string) =>
      hoursSpanning([
        period("Lunch", "12:00", "14:30", cutoff),
        period("Dinner", "17:30", "22:30"),
      ]);
    expect(lastBookingsWithinHours(hours("14:00"))).toBe(true);
    expect(lastBookingsWithinHours(hours("15:00"))).toBe(false);
  });
});

describe("the openHours payload with periods", () => {
  const hours = hoursSpanning([
    period(" Dinner ", "17:30", "22:30", "22:00"),
    period("Lunch", "12:00", "14:30"),
  ]);
  const entry = {
    day: 1,
    open: "12:00",
    close: "22:30",
    lastBooking: "22:00",
    periods: [
      { name: "Lunch", open: "12:00", close: "14:30" },
      { name: "Dinner", open: "17:30", close: "22:30", lastBooking: "22:00" },
    ],
  };

  it("goes out trimmed and in opening order", () => {
    expect(buildOpenHoursPayload(false, {}, hours)[0]).toEqual(entry);
  });

  it("reads back to the same payload, so a saved form is not left with changes", () => {
    const restaurant = { openHours: [entry] } as unknown as RestaurantDto;
    expect(buildOpenHoursPayload(false, {}, dayHoursOf(restaurant, 1))[0]).toEqual(entry);
    expect(buildOpenHoursPayload(false, {}, weekHoursFromPayload([entry])[1])[0]).toEqual(entry);
  });
});
