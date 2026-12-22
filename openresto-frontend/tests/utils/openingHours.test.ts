import { setActiveLocale } from "@/utils/locale";
import {
  bookingTimePickerBounds,
  bookingTimeWindows,
  formatHoursForDate,
  getPeriodsForDate,
  getHoursForDay,
  getHoursForDate,
  getIsoDayFromDateString,
  getLastBookingForDate,
  getLastBookingForDay,
  getNextOpening,
  hasCustomHours,
  isOpenNow,
  isWithinServiceWindow,
  isoDayShortName,
  lastBookingOptions,
  parseOpenDays,
  bookingSlotToServiceDayMinutes,
  summarizeHours,
} from "@/utils/openingHours";

const uniformRestaurant = {
  openTime: "09:00",
  closeTime: "22:00",
  openHours: [1, 2, 3, 4, 5, 6, 7].map((day) => ({ day, open: "09:00", close: "22:00" })),
};

const customRestaurant = {
  openTime: "09:00",
  closeTime: "22:00",
  openHours: [
    { day: 1, open: "09:00", close: "22:00" },
    { day: 2, open: "09:00", close: "22:00" },
    { day: 3, open: "09:00", close: "22:00" },
    { day: 4, open: "09:00", close: "22:00" },
    { day: 5, open: "09:00", close: "23:00" },
    { day: 6, open: "11:00", close: "23:30" },
    { day: 7, open: "12:00", close: "16:00" },
  ],
};

describe("getHoursForDay", () => {
  it("returns the per-day entry when present", () => {
    expect(getHoursForDay(customRestaurant, 6)).toEqual({ open: "11:00", close: "23:30" });
  });

  it("falls back to openTime/closeTime when openHours is missing", () => {
    expect(getHoursForDay({ openTime: "10:00", closeTime: "20:00" }, 3)).toEqual({
      open: "10:00",
      close: "20:00",
    });
  });

  it("falls back to defaults when nothing is set", () => {
    expect(getHoursForDay({}, 1)).toEqual({ open: "09:00", close: "22:00" });
  });

  it("falls back for a day missing from openHours", () => {
    const partial = {
      openTime: "08:00",
      closeTime: "18:00",
      openHours: [{ day: 6, open: "11:00", close: "23:00" }],
    };
    expect(getHoursForDay(partial, 2)).toEqual({ open: "08:00", close: "18:00" });
  });
});

describe("getIsoDayFromDateString", () => {
  it("maps Monday to 1", () => {
    expect(getIsoDayFromDateString("2026-06-01")).toBe(1);
  });

  it("maps Sunday to 7", () => {
    expect(getIsoDayFromDateString("2026-06-07")).toBe(7);
  });

  it("maps Saturday to 6", () => {
    expect(getIsoDayFromDateString("2026-10-10")).toBe(6);
  });
});

describe("getHoursForDate", () => {
  it("resolves hours via the date's day of week", () => {
    expect(getHoursForDate(customRestaurant, "2026-10-10")).toEqual({
      open: "11:00",
      close: "23:30",
    });
  });
});

describe("parseOpenDays", () => {
  it("parses a comma-separated list", () => {
    expect(parseOpenDays("1,2,3")).toEqual([1, 2, 3]);
  });

  it("ignores out-of-range values", () => {
    expect(parseOpenDays("0,1,8,7")).toEqual([1, 7]);
  });

  it("returns all days for empty or missing input", () => {
    expect(parseOpenDays(undefined)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(parseOpenDays("")).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(parseOpenDays("nope")).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});

describe("hasCustomHours", () => {
  it("is false when hours are uniform", () => {
    expect(hasCustomHours(uniformRestaurant)).toBe(false);
  });

  it("is true when any day differs", () => {
    expect(hasCustomHours(customRestaurant)).toBe(true);
  });

  it("is false when openHours is missing or empty", () => {
    expect(hasCustomHours({})).toBe(false);
    expect(hasCustomHours({ openHours: [] })).toBe(false);
  });

  it("is true when only a day's last booking time differs", () => {
    const week = uniformRestaurant.openHours.map((h) =>
      h.day === 5 ? { ...h, lastBooking: "20:15" } : h
    );
    expect(hasCustomHours({ openHours: week })).toBe(true);
  });

  it("treats a null and a missing last booking as the same", () => {
    const week = uniformRestaurant.openHours.map((h) =>
      h.day === 5 ? { ...h, lastBooking: null } : h
    );
    expect(hasCustomHours({ openHours: week })).toBe(false);
  });
});

describe("getLastBookingForDay", () => {
  const withCutoffs = {
    ...uniformRestaurant,
    lastBookingTime: "20:15",
    openHours: uniformRestaurant.openHours.map((h) =>
      h.day === 6 ? { ...h, lastBooking: "21:00" } : h
    ),
  };

  it("uses the day's own value over the restaurant-wide one", () => {
    expect(getLastBookingForDay(withCutoffs, 6)).toBe("21:00");
  });

  it("falls back to the restaurant-wide value", () => {
    expect(getLastBookingForDay(withCutoffs, 2)).toBe("20:15");
  });

  it("is null when neither is set", () => {
    expect(getLastBookingForDay(uniformRestaurant, 2)).toBeNull();
    expect(getLastBookingForDay({ lastBookingTime: "" }, 2)).toBeNull();
  });

  it("resolves through a date", () => {
    expect(getLastBookingForDate(withCutoffs, "2026-10-10")).toBe("21:00");
  });
});

describe("isWithinServiceWindow", () => {
  it("includes the opening time and excludes the closing time", () => {
    expect(isWithinServiceWindow("09:00", "22:00", "09:00")).toBe(true);
    expect(isWithinServiceWindow("09:00", "22:00", "21:45")).toBe(true);
    expect(isWithinServiceWindow("09:00", "22:00", "22:00")).toBe(false);
    expect(isWithinServiceWindow("09:00", "22:00", "08:45")).toBe(false);
  });

  it("wraps past midnight when close is before open", () => {
    expect(isWithinServiceWindow("18:00", "02:00", "23:30")).toBe(true);
    expect(isWithinServiceWindow("18:00", "02:00", "01:45")).toBe(true);
    expect(isWithinServiceWindow("18:00", "02:00", "02:00")).toBe(false);
    expect(isWithinServiceWindow("18:00", "02:00", "12:00")).toBe(false);
  });

  it("covers every time when open and close match", () => {
    expect(isWithinServiceWindow("00:00", "00:00", "13:00")).toBe(true);
  });
});

// Mirrors the server's ServiceWindowHelper.IsServingAt, which gates a waitlist join.
describe("isOpenNow", () => {
  // Thursday 2026-01-01 in UTC.
  const at = (time: string) => jest.setSystemTime(new Date(`2026-01-01T${time}:00Z`));
  const restaurant = (open: string, close: string, openDays = "1,2,3,4,5,6,7") => ({
    openTime: open,
    closeTime: close,
    openDays,
    timezone: "UTC",
  });

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("covers today's window, opening inclusive and closing exclusive", () => {
    at("09:00");
    expect(isOpenNow(restaurant("09:00", "22:00"))).toBe(true);
    at("22:00");
    expect(isOpenNow(restaurant("09:00", "22:00"))).toBe(false);
  });

  it("reads equal open and close times as open all day", () => {
    at("03:00");
    expect(isOpenNow(restaurant("00:00", "00:00"))).toBe(true);
  });

  it("covers yesterday's service running past midnight, only if yesterday was open", () => {
    at("01:00");
    // Wednesday 18:00 through 02:00 reaches Thursday 01:00.
    expect(isOpenNow(restaurant("18:00", "02:00", "3"))).toBe(true);
    expect(isOpenNow(restaurant("18:00", "02:00", "4"))).toBe(false);
  });

  it("reads a closed date exception as shut", () => {
    at("12:00");
    expect(
      isOpenNow({
        ...restaurant("00:00", "00:00"),
        dateExceptions: [{ date: "2026-01-01", type: "closed" }] as never,
      })
    ).toBe(false);
  });
});

describe("lastBookingOptions", () => {
  it("runs from opening to a quarter before close", () => {
    expect(lastBookingOptions("18:00", "19:00")).toEqual(["18:00", "18:15", "18:30", "18:45"]);
  });

  it("continues into the next morning for an overnight window", () => {
    const options = lastBookingOptions("23:00", "01:00");
    expect(options[0]).toBe("23:00");
    expect(options).toContain("23:45");
    expect(options).toContain("00:00");
    expect(options[options.length - 1]).toBe("00:45");
  });

  it("offers the whole day when open and close match", () => {
    const options = lastBookingOptions("00:00", "00:00");
    expect(options).toHaveLength(96);
    expect(options[95]).toBe("23:45");
  });
});

describe("bookingTimePickerBounds", () => {
  it("runs from open to close with no last booking time", () => {
    expect(bookingTimePickerBounds({ open: "11:00", close: "22:00", lastBooking: null })).toEqual({
      min: "11:00",
      max: "22:00",
    });
  });

  it("caps the picker at a last booking time before close", () => {
    expect(
      bookingTimePickerBounds({ open: "11:00", close: "22:00", lastBooking: "20:15" })
    ).toEqual({
      min: "11:00",
      max: "20:15",
    });
  });

  it("preserves an after-midnight close time for an overnight service", () => {
    expect(bookingTimePickerBounds({ open: "15:00", close: "02:00", lastBooking: null })).toEqual({
      min: "15:00",
      max: "02:00",
    });
  });

  it("caps an overnight picker at a last booking before or after midnight, ignoring out-of-window cutoffs", () => {
    expect(
      bookingTimePickerBounds({ open: "18:00", close: "02:00", lastBooking: "23:00" })
    ).toEqual({ min: "18:00", max: "23:00" });
    expect(
      bookingTimePickerBounds({ open: "18:00", close: "02:00", lastBooking: "00:30" })
    ).toEqual({ min: "18:00", max: "00:30" });
    expect(
      bookingTimePickerBounds({ open: "18:00", close: "02:00", lastBooking: "12:00" })
    ).toEqual({ min: "18:00", max: "02:00" });
  });

  it("expands a 24-hour service (open === close) across all 96 quarter-hours", () => {
    expect(bookingTimePickerBounds({ open: "00:00", close: "00:00", lastBooking: null })).toEqual({
      min: "00:00",
      max: "23:45",
    });
    expect(bookingTimePickerBounds({ open: "15:00", close: "15:00", lastBooking: null })).toEqual({
      min: "00:00",
      max: "23:45",
    });
  });
});

describe("bookingSlotToServiceDayMinutes", () => {
  it("keeps times at or after the service opening on the same day", () => {
    expect(bookingSlotToServiceDayMinutes("15:00", "15:00")).toBe(15 * 60);
    expect(bookingSlotToServiceDayMinutes("23:45", "15:00")).toBe(23 * 60 + 45);
  });

  it("offsets times before the service opening past midnight", () => {
    expect(bookingSlotToServiceDayMinutes("00:00", "15:00")).toBe(24 * 60);
    expect(bookingSlotToServiceDayMinutes("01:30", "15:00")).toBe(25 * 60 + 30);
  });
});

describe("summarizeHours", () => {
  it("returns the single range for uniform hours", () => {
    expect(summarizeHours(uniformRestaurant)).toBe("09:00–22:00");
  });

  it("returns a varies hint for custom hours without a day", () => {
    expect(summarizeHours(customRestaurant)).toBe("Varies by day");
  });

  it("returns the day's hours when a day is given", () => {
    expect(summarizeHours(customRestaurant, 7)).toBe("12:00–16:00 today");
  });
});

describe("isoDayShortName", () => {
  it("names each ISO day", () => {
    expect(isoDayShortName(1)).toBe("Mon");
    expect(isoDayShortName(7)).toBe("Sun");
  });

  it("returns an empty string for a day outside 1-7", () => {
    expect(isoDayShortName(0)).toBe("");
    expect(isoDayShortName(8)).toBe("");
  });
});

describe("getNextOpening", () => {
  const hours = {
    openTime: "09:00",
    closeTime: "22:00",
    openHours: [
      { day: 1, open: "09:00", close: "22:00" },
      { day: 5, open: "08:00", close: "23:00" },
    ],
  };

  it("finds the next open day after the given one", () => {
    expect(getNextOpening(hours, 4, [1, 5])).toEqual({ isoDay: 5, open: "08:00" });
  });

  it("wraps around the week rather than stopping at Sunday", () => {
    expect(getNextOpening(hours, 6, [1, 5])).toEqual({ isoDay: 1, open: "09:00" });
  });

  it("skips the day it starts from, so a weekly-only opening points at next week", () => {
    expect(getNextOpening(hours, 5, [5])).toEqual({ isoDay: 5, open: "08:00" });
  });

  it("returns null when the location never opens", () => {
    expect(getNextOpening(hours, 3, [])).toBeNull();
  });

  it("falls back to the uniform hours for a day with no per-day entry", () => {
    expect(getNextOpening(hours, 1, [3])).toEqual({ isoDay: 3, open: "09:00" });
  });
});

describe("date exceptions (#521)", () => {
  const { isOpenOnDate } = require("@/utils/openingHours");
  // 2026-12-25 is a Friday; 2026-12-27 is a Sunday.
  const r = {
    openTime: "09:00",
    closeTime: "22:00",
    openDays: "1,2,3,4,5",
    lastBookingTime: "21:00",
    dateExceptions: [
      { date: "2026-12-25", type: "closed" as const },
      { date: "2026-12-27", type: "specialHours" as const, open: "12:00", close: "16:00" },
      {
        date: "2026-12-31",
        type: "specialHours" as const,
        open: "18:00",
        close: "01:00",
        lastBooking: "23:00",
      },
      { date: "2026-12-24", type: "walkInOnly" as const },
    ],
  };

  it("closes a closed date on an open weekday and leaves the next day open", () => {
    expect(isOpenOnDate(r, "2026-12-25")).toBe(false);
    expect(isOpenOnDate(r, "2026-12-28")).toBe(true);
  });

  it("opens a special-hours date on a closed weekday", () => {
    expect(isOpenOnDate(r, "2026-12-27")).toBe(true);
    expect(isOpenOnDate(r, "2026-12-20")).toBe(false);
  });

  it("keeps a walk-in-only date open on the weekly hours", () => {
    expect(isOpenOnDate(r, "2026-12-24")).toBe(true);
    expect(getHoursForDate(r, "2026-12-24")).toEqual({ open: "09:00", close: "22:00" });
  });

  it("replaces the weekday's hours with the special hours, and falls back the day after", () => {
    expect(getHoursForDate(r, "2026-12-27")).toEqual({ open: "12:00", close: "16:00" });
    expect(getHoursForDate(r, "2026-12-28")).toEqual({ open: "09:00", close: "22:00" });
  });

  it("gives a special-hours date only its own last booking time", () => {
    expect(getLastBookingForDate(r, "2026-12-31")).toBe("23:00");
    expect(getLastBookingForDate(r, "2026-12-27")).toBeNull();
    expect(getLastBookingForDate(r, "2026-12-28")).toBe("21:00");
  });
});

describe("localized weekday labels", () => {
  afterEach(() => setActiveLocale(undefined));

  it.each(["en", "nl", "fr", "de", "es"])("formats Thursday in %s", (locale) => {
    setActiveLocale(locale);
    expect(isoDayShortName(4)).toBe(
      new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(
        new Date(Date.UTC(2026, 0, 8))
      )
    );
  });
});

describe("a day split into periods", () => {
  const lunch = { name: "Lunch", open: "12:00", close: "14:30", lastBooking: "14:00" };
  const dinner = { name: "Dinner", open: "17:30", close: "01:00" };
  // 2026-01-01 is a Thursday.
  const split = {
    openDays: "4",
    timezone: "UTC",
    openHours: [{ day: 4, open: "12:00", close: "01:00", periods: [lunch, dinner] }],
  };

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it.each([
    ["2026-01-01T13:00:00Z", true],
    ["2026-01-01T14:30:00Z", false],
    ["2026-01-01T17:00:00Z", false],
    ["2026-01-01T17:30:00Z", true],
    ["2026-01-02T00:30:00Z", true],
    ["2026-01-02T01:00:00Z", false],
  ])("at %s isOpenNow is %s", (now, open) => {
    jest.setSystemTime(new Date(now));
    expect(isOpenNow(split)).toBe(open);
  });

  it("lists its periods for the date", () => {
    expect(getPeriodsForDate(split, "2026-01-01")).toEqual([
      lunch,
      { ...dinner, lastBooking: null },
    ]);
    expect(formatHoursForDate(split, "2026-01-01")).toBe("12:00 – 14:30, 17:30 – 01:00");
  });

  it("is one window on a special-hours date", () => {
    const special = {
      ...split,
      dateExceptions: [
        { date: "2026-01-01", type: "specialHours" as const, open: "13:00", close: "18:00" },
      ],
    };
    expect(getPeriodsForDate(special, "2026-01-01")).toEqual([
      { name: null, open: "13:00", close: "18:00", lastBooking: null },
    ]);
  });

  it("offers starts up to the cutoff, or a quarter-hour before close without one", () => {
    expect(bookingTimeWindows(getPeriodsForDate(split, "2026-01-01"))).toEqual([
      { min: "12:00", max: "14:00" },
      { min: "17:30", max: "00:45" },
    ]);
  });

  it("makes the week custom when only one day is split", () => {
    const span = { open: "12:00", close: "01:00" };
    expect(hasCustomHours({ openHours: [{ day: 1, ...span }, split.openHours[0]] })).toBe(true);
  });
});
