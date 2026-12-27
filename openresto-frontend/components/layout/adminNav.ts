import type { Href } from "expo-router";
import type { TFunction } from "i18next";
import type { IconName } from "@/components/common/Icon";
import type { Capability } from "@/constants/roles";

export interface NavItem {
  id: string;
  label: string;
  icon: IconName;
  href: Href;
  match: (p: string) => boolean;
  /** When set, the entry only renders for a role that holds this capability. */
  capability?: Capability;
  /** Where a phone lists the screen. Setup screens have no place, to keep its nav to what a shift needs. */
  phone?: "tab" | "more";
}

/** Module-scope labels would resolve before `LocaleContext` picks a locale and never
 * re-render on a language switch, so the nav is built fresh from `t` on every render. */
export function getNavSections(t: TFunction): { heading: string; items: NavItem[] }[] {
  return [
    {
      heading: t("admin.sidebar.nav.sections.manage"),
      items: [
        {
          id: "overview",
          label: t("admin.sidebar.nav.items.overview"),
          icon: "grid-outline" as const,
          href: "/admin/dashboard" as const,
          match: (p: string) => p === "/admin/dashboard",
          phone: "tab" as const,
        },
        {
          id: "bookings",
          label: t("admin.sidebar.nav.items.bookings"),
          icon: "calendar-outline" as const,
          href: "/admin/bookings" as const,
          match: (p: string) => p === "/admin/bookings" || p.startsWith("/admin/bookings/"),
          phone: "tab" as const,
        },
        {
          id: "tonight",
          label: t("admin.sidebar.nav.items.tonight"),
          icon: "restaurant-outline" as const,
          href: "/admin/tonight" as const,
          match: (p: string) => p === "/admin/tonight",
          phone: "tab" as const,
        },
        {
          id: "waitlist",
          label: t("admin.sidebar.nav.items.waitlist"),
          icon: "hourglass-outline" as const,
          href: "/admin/waitlist" as const,
          match: (p: string) => p === "/admin/waitlist",
          phone: "tab" as const,
        },
        {
          id: "locations",
          label: t("admin.sidebar.nav.items.locations"),
          icon: "storefront-outline" as const,
          href: "/admin/locations" as const,
          match: (p: string) => p === "/admin/locations",
        },
        {
          id: "notifications",
          label: t("admin.sidebar.nav.items.notifications"),
          icon: "notifications-outline" as const,
          href: "/admin/notifications" as const,
          match: (p: string) => p === "/admin/notifications",
          phone: "more" as const,
        },
        {
          id: "activity",
          label: t("admin.sidebar.nav.items.activity"),
          icon: "receipt-outline" as const,
          href: "/admin/activity" as const,
          match: (p: string) => p === "/admin/activity",
          capability: "view:audit" as const,
        },
      ],
    },
    {
      heading: t("admin.sidebar.nav.sections.configure"),
      items: [
        {
          id: "brand",
          label: t("admin.sidebar.nav.items.brand"),
          icon: "color-palette-outline" as const,
          // /admin/settings redirects here, so it owns the bare path's highlight too.
          href: "/admin/settings/brand" as const,
          match: (p: string) => p === "/admin/settings/brand" || p === "/admin/settings",
        },
        {
          id: "emailPush",
          label: t("admin.sidebar.nav.items.emailPush"),
          icon: "mail-outline" as const,
          href: "/admin/settings/email" as const,
          match: (p: string) => p === "/admin/settings/email",
        },
        {
          id: "users",
          label: t("admin.sidebar.nav.items.users"),
          icon: "people-outline" as const,
          href: "/admin/settings/users" as const,
          match: (p: string) => p === "/admin/settings/users",
          capability: "manage:users" as const,
        },
        {
          id: "apiKeys",
          label: t("admin.sidebar.nav.items.apiKeys"),
          icon: "key-outline" as const,
          href: "/admin/settings/api-keys" as const,
          match: (p: string) => p === "/admin/settings/api-keys" || p === "/admin/settings/plugins",
          capability: "manage:api-keys" as const,
        },
        {
          id: "embed",
          label: t("admin.sidebar.nav.items.embed"),
          icon: "code-slash-outline" as const,
          href: "/admin/settings/embed" as const,
          match: (p: string) => p === "/admin/settings/embed",
          capability: "manage:embed" as const,
        },
        {
          id: "nativeApp",
          label: t("admin.sidebar.nav.items.nativeApp"),
          icon: "phone-portrait-outline" as const,
          href: "/admin/settings/native-app" as const,
          match: (p: string) => p === "/admin/settings/native-app",
        },
        {
          id: "account",
          label: t("admin.sidebar.nav.items.account"),
          icon: "person-circle-outline" as const,
          href: "/admin/settings/account" as const,
          match: (p: string) => p === "/admin/settings/account",
        },
      ],
    },
  ];
}

export function phoneNavItems(t: TFunction, place: NavItem["phone"]): NavItem[] {
  return getNavSections(t)
    .flatMap((section) => section.items)
    .filter((item) => item.phone === place);
}
