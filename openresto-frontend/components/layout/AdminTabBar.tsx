import { Pressable, View } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import { Icon } from "@/components/common/Icon";
import { useAppTheme } from "@/hooks/use-app-theme";
import { useUnreadNotifications } from "@/hooks/use-unread-notifications";
import { phoneNavItems, type NavItem } from "./adminNav";
import { styles } from "./AdminTabBar.styles";

/**
 * The admin's navigation on a phone, in place of `AdminSidebar`. Screens the nav files under
 * "more" light the More tab, which also carries their unread count.
 *
 * @see [AdminTabBar.test.tsx](../../tests/components/layout/AdminTabBar.test.tsx) — pins the five
 * tabs, which one is current, and the unread count on More.
 */
export default function AdminTabBar() {
  const { t } = useTranslation();
  const pathname = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, primaryColor } = useAppTheme();
  const unread = useUnreadNotifications();

  const tabs: NavItem[] = [
    ...phoneNavItems(t, "tab"),
    {
      id: "more",
      label: t("admin.sidebar.nav.items.more"),
      icon: "menu-outline",
      href: "/admin/more",
      match: (p) => p === "/admin/more" || phoneNavItems(t, "more").some((item) => item.match(p)),
    },
  ];

  return (
    <View
      role="navigation"
      testID="admin-tab-bar"
      style={[
        styles.bar,
        {
          backgroundColor: colors.card,
          borderTopColor: colors.border,
          paddingBottom: insets.bottom,
        },
      ]}
    >
      {tabs.map(({ id, label, icon, href, match }) => {
        const active = match(pathname);
        const tint = active ? primaryColor : colors.muted;
        const badge = id === "more" && unread > 0;
        return (
          <Pressable
            key={id}
            testID={`admin-tab-${id}`}
            onPress={() => router.push(href)}
            accessibilityRole="link"
            accessibilityLabel={
              badge ? t("admin.sidebar.nav.unreadLabel", { label, count: unread }) : label
            }
            aria-current={active ? "page" : undefined}
            style={styles.tab}
          >
            <View>
              <Icon name={icon} size="xl" color={tint} />
              {badge && <View style={[styles.dot, { backgroundColor: primaryColor }]} />}
            </View>
            <ThemedText style={[styles.label, { color: tint }]} numberOfLines={1}>
              {label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}
