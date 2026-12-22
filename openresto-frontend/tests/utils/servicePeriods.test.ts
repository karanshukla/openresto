import type { RestaurantDto } from "@/api/restaurants";
import i18n from "@/i18n";
import { periodLabel, periodNamesOf } from "@/utils/servicePeriods";

const location = (openDays: string, ...days: (string[] | null)[]) =>
  ({
    openDays,
    openHours: days.map((names, i) => ({
      day: i + 1,
      open: "12:00",
      close: "22:00",
      periods: names?.map((name) => ({ name, open: "12:00", close: "22:00" })),
    })),
  }) as unknown as RestaurantDto;

describe("periodNamesOf", () => {
  it("is Lunch and Dinner for locations without periods", () => {
    expect(periodNamesOf([])).toEqual(["Lunch", "Dinner"]);
    expect(periodNamesOf([location("1,2", null, null)])).toEqual(["Lunch", "Dinner"]);
  });

  it("is only the location's own names when every open day is split", () => {
    expect(periodNamesOf([location("1", ["Brunch", "Supper"], null)])).toEqual([
      "Brunch",
      "Supper",
    ]);
  });

  it("lists each name across locations once", () => {
    expect(periodNamesOf([location("1", ["Lunch", "Tea"]), location("1", null)])).toEqual([
      "Lunch",
      "Tea",
      "Dinner",
    ]);
  });
});

describe("periodLabel", () => {
  it("translates the two default names and leaves the location's own as typed", () => {
    const t = i18n.getFixedT("en");
    expect(periodLabel("Dinner", t)).toBe("Dinner");
    expect(periodLabel("Tea", t)).toBe("Tea");
  });
});
