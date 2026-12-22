import {
  latestStartMinutes as latestStartOfPeriod,
  suggestDate,
  suggestNextBooking,
} from "@/components/booking/bookingSuggestions";
import { getNowInTimezone } from "@/utils/date";
import { getPeriodsForDate, type HoursSource } from "@/utils/openingHours";

jest.mock("@/utils/date", () => ({
  getNowInTimezone: jest.fn(),
}));

// 2026-06-23 is a Tuesday.
const tuesday = "2026-06-23";
const restaurant = { openTime: "11:00", closeTime: "22:00" };

const latestStartMinutes = (hours: HoursSource, date: string) =>
  latestStartOfPeriod(getPeriodsForDate(hours, date)[0]);

describe("latestStartMinutes", () => {
  it("keeps the form's existing before-close margin when the day has no last booking time", () => {
    expect(latestStartMinutes(restaurant, tuesday)).toBe(21 * 60 + 45);
  });

  it("is the day's last booking time when it has one", () => {
    expect(latestStartMinutes({ ...restaurant, lastBookingTime: "20:15" }, tuesday)).toBe(
      20 * 60 + 15
    );
  });

  it("prefers the day's own last booking over the restaurant-wide one", () => {
    const perDay = {
      ...restaurant,
      lastBookingTime: "20:15",
      openHours: [{ day: 2, open: "11:00", close: "22:00", lastBooking: "19:00" }],
    };
    expect(latestStartMinutes(perDay, tuesday)).toBe(19 * 60);
  });

  it("extends past midnight for an overnight closing time", () => {
    expect(latestStartMinutes({ openTime: "15:00", closeTime: "02:00" }, tuesday)).toBe(
      25 * 60 + 45
    );
  });

  it("offsets an after-midnight last booking time past midnight", () => {
    expect(
      latestStartMinutes(
        { openTime: "15:00", closeTime: "02:00", lastBookingTime: "00:30" },
        tuesday
      )
    ).toBe(24 * 60 + 30);
  });
});

describe("suggestDate", () => {
  it("keeps today while the last booking time is still ahead", () => {
    (getNowInTimezone as jest.Mock).mockReturnValue({ dateStr: tuesday, hours: 20, minutes: 0 });
    expect(suggestDate({ ...restaurant, lastBookingTime: "20:15" }, "UTC")).toBe(tuesday);
  });

  it("moves to tomorrow once the last booking time has passed", () => {
    (getNowInTimezone as jest.Mock).mockReturnValue({ dateStr: tuesday, hours: 20, minutes: 30 });
    expect(suggestDate({ ...restaurant, lastBookingTime: "20:15" }, "UTC")).toBe("2026-06-24");
  });
});

describe("suggestNextBooking", () => {
  const weekend = {
    openTime: "11:00",
    closeTime: "20:00",
    lastBookingTime: "19:30",
    openDays: "5,6,7",
  };

  it("defaults to Friday at opening after Sunday's last booking slot", () => {
    (getNowInTimezone as jest.Mock).mockReturnValue({
      dateStr: "2026-11-22",
      hours: 20,
      minutes: 0,
    });
    expect(suggestNextBooking(weekend, "Europe/Amsterdam")).toEqual({
      date: "2026-11-27",
      time: "11:00",
    });
  });

  it("uses the next valid interval when today's last slot has not passed", () => {
    (getNowInTimezone as jest.Mock).mockReturnValue({
      dateStr: "2026-11-22",
      hours: 19,
      minutes: 0,
    });
    expect(suggestNextBooking(weekend, "Europe/Amsterdam")).toEqual({
      date: "2026-11-22",
      time: "19:15",
    });
  });

  it("skips a closed exception even if the weekday is normally open", () => {
    (getNowInTimezone as jest.Mock).mockReturnValue({
      dateStr: "2026-11-22",
      hours: 20,
      minutes: 0,
    });
    expect(
      suggestNextBooking(
        { ...weekend, dateExceptions: [{ date: "2026-11-27", type: "closed" }] },
        "Europe/Amsterdam"
      )
    ).toEqual({ date: "2026-11-28", time: "11:00" });
  });

  it("uses a special-hours exception on a normally closed weekday", () => {
    (getNowInTimezone as jest.Mock).mockReturnValue({
      dateStr: "2026-11-22",
      hours: 20,
      minutes: 0,
    });
    expect(
      suggestNextBooking(
        {
          ...weekend,
          dateExceptions: [
            {
              date: "2026-11-24",
              type: "specialHours",
              open: "15:00",
              close: "20:00",
              lastBooking: "19:00",
            },
          ],
        },
        "Europe/Amsterdam"
      )
    ).toEqual({ date: "2026-11-24", time: "15:00" });
  });

  it("skips a walk-in-only day", () => {
    (getNowInTimezone as jest.Mock).mockReturnValue({
      dateStr: "2026-11-22",
      hours: 20,
      minutes: 0,
    });
    expect(suggestNextBooking({ ...weekend, walkInDays: "5" }, "Europe/Amsterdam")).toEqual({
      date: "2026-11-28",
      time: "11:00",
    });
  });

  it("honours the minimum notice and slot interval", () => {
    (getNowInTimezone as jest.Mock).mockReturnValue({
      dateStr: "2026-11-22",
      hours: 11,
      minutes: 4,
    });
    expect(
      suggestNextBooking(
        { ...weekend, minBookingNoticeMinutes: 45, bookingSlotIntervalMinutes: 30 },
        "Europe/Amsterdam"
      )
    ).toEqual({ date: "2026-11-22", time: "12:00" });
  });

  it("returns null if no slot is within the configured booking horizon", () => {
    (getNowInTimezone as jest.Mock).mockReturnValue({
      dateStr: "2026-11-22",
      hours: 20,
      minutes: 0,
    });
    expect(
      suggestNextBooking({ ...weekend, maxBookingDaysAhead: 1 }, "Europe/Amsterdam")
    ).toBeNull();
  });

  it("suggests opening time and after-midnight slots for an overnight service (15:00–02:00)", () => {
    const overnight = {
      openTime: "15:00",
      closeTime: "02:00",
      openDays: "1,2,3,4,5,6,7",
    };

    (getNowInTimezone as jest.Mock).mockReturnValue({
      dateStr: "2026-11-22",
      hours: 12,
      minutes: 0,
    });
    expect(suggestNextBooking(overnight, "UTC")).toEqual({
      date: "2026-11-22",
      time: "15:00",
    });

    (getNowInTimezone as jest.Mock).mockReturnValue({
      dateStr: "2026-11-22",
      hours: 23,
      minutes: 50,
    });
    expect(suggestNextBooking(overnight, "UTC")).toEqual({
      date: "2026-11-22",
      time: "00:00",
    });

    expect(suggestNextBooking({ ...overnight, lastBookingTime: "23:30" }, "UTC")).toEqual({
      date: "2026-11-23",
      time: "15:00",
    });
  });
});

describe("suggestNextBooking on a day split into periods", () => {
  const split = {
    ...restaurant,
    openDays: "2",
    bookingSlotIntervalMinutes: 30,
    openHours: [
      {
        day: 2,
        open: "12:00",
        close: "22:30",
        periods: [
          { name: "Lunch", open: "12:00", close: "14:30" },
          { name: "Dinner", open: "17:45", close: "22:30" },
        ],
      },
    ],
  };

  it.each([
    [12, 10, "12:30"],
    [14, 20, "17:45"],
    [16, 0, "17:45"],
    [18, 0, "18:15"],
  ])("at %i:%i suggests %s", (hours, minutes, time) => {
    (getNowInTimezone as jest.Mock).mockReturnValue({ dateStr: tuesday, hours, minutes });
    expect(suggestNextBooking(split, "UTC")).toEqual({ date: tuesday, time });
  });
});
