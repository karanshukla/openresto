import type { IconName } from "@/components/common/Icon";

export const LOCATION_TABS = ["details", "hours", "bookings", "tables"] as const;

export type LocationTab = (typeof LOCATION_TABS)[number];

export const LOCATION_TAB_ICONS: Record<LocationTab, IconName> = {
  details: "storefront-outline",
  hours: "time-outline",
  bookings: "calendar-outline",
  tables: "grid-outline",
};
