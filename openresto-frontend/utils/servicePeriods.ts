import type { TFunction } from "i18next";
import type { DayHoursDto, RestaurantDto } from "@/api/restaurants";
import { parseOpenDays } from "@/utils/openingHours";

/** What a location's times are grouped under until it names periods of its own. */
export const DEFAULT_PERIOD_NAMES = ["Lunch", "Dinner"];

/**
 * A period name as shown. Lunch and Dinner are the names every location starts with, so they are
 * translated; anything the location typed itself is shown as typed.
 */
export function periodLabel(name: string, t: TFunction): string {
  if (name === "Lunch") return t("restaurant.filterBar.lunch");
  if (name === "Dinner") return t("restaurant.filterBar.dinner");
  return name;
}

/**
 * The names a guest can filter these locations by, each listed once. A location with an open day
 * that isn't split into periods has its times grouped as lunch and dinner by the server, so it
 * adds those two.
 *
 * @see [servicePeriods.test.ts](../tests/utils/servicePeriods.test.ts) — pins the two defaults,
 * and that custom names replace them only when every open day is split.
 */
export function periodNamesOf(restaurants: RestaurantDto[]): string[] {
  const names = restaurants.flatMap((restaurant) => {
    const openDays = parseOpenDays(restaurant.openDays);
    const days = (restaurant.openHours ?? []).filter((h) => openDays.includes(h.day));
    if (days.length === 0) return DEFAULT_PERIOD_NAMES;
    return days.flatMap((day) => namesOn(day) ?? DEFAULT_PERIOD_NAMES);
  });
  return names.length > 0 ? [...new Set(names)] : DEFAULT_PERIOD_NAMES;
}

function namesOn(day: DayHoursDto): string[] | null {
  return day.periods?.length ? day.periods.map((p) => p.name) : null;
}
