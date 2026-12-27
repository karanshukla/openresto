import { View, Pressable, Platform, type ViewStyle } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { ThemedView } from "@/components/themed-view";
import { ThemedText } from "@/components/themed-text";
import { useTheme } from "@/context/ThemeContext";
import { useAuth } from "@/context/AuthContext";
import { roleDisplayLabel } from "@/constants/roles";
import { theme } from "@/theme/theme";
import { useAppTheme } from "@/hooks/use-app-theme";
import { hexToRgba } from "@/utils/colors";
import { useEffect, useState } from "react";
import { fetchRestaurants } from "@/api/restaurants";
import { useUnreadNotifications } from "@/hooks/use-unread-notifications";
import LanguageSwitcher from "@/components/common/LanguageSwitcher";
import { getNavSections } from "./adminNav";
import { styles } from "./AdminSidebar.styles";
import { Icon } from "@/components/common/Icon";
import { BrandGlyph } from "@/components/common/BrandGlyph";

export default function AdminSidebar() {
  const { t } = useTranslation();
  const pathname = usePathname();
  const router = useRouter();
  const { colors, isDark, brand, primaryColor: PRIMARY } = useAppTheme();
  const { toggle } = useTheme();
  const { user, signOut, can } = useAuth();
  const navSections = getNavSections(t);
  const [locationCount, setLocationCount] = useState(0);
  const unreadNotifCount = useUnreadNotifications();
  const insets = useSafeAreaInsets();

  const hoverBg = isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)";
  const activeBg = isDark ? hexToRgba(PRIMARY, 0.18) : hexToRgba(PRIMARY, 0.09);

  useEffect(() => {
    fetchRestaurants().then((data) => setLocationCount(data.length));
  }, []);

  const handleLogout = async () => {
    await signOut();
    router.replace("/admin/login");
  };

  return (
    <ThemedView
      lightColor={theme.colors.white}
      style={[
        styles.sidebar,
        {
          borderRightColor: colors.border,
          paddingTop: Math.max(insets.top, 8),
          paddingBottom: Math.max(insets.bottom, 8),
        },

        // Sticky and self-scrolling: the nav is tall enough now that a short viewport
        // would otherwise clip the footer (identity, theme toggle, log out).
        Platform.OS === "web"
          ? ({
              position: "sticky",
              top: 0,
              height: "100%",
              overflowY: "auto",
            } as unknown as ViewStyle)
          : { height: "100%" },
      ]}
    >
      <View style={styles.brand}>
        <View style={[styles.brandIcon, { backgroundColor: PRIMARY }]}>
          <BrandGlyph iconId={brand.faviconIcon} size="md" color={theme.colors.white} />
        </View>
        <View style={styles.brandTextGroup}>
          <ThemedText style={styles.brandName} numberOfLines={1}>
            {brand.appName}
          </ThemedText>
          <ThemedText style={[styles.brandSub, { color: colors.muted }]} numberOfLines={1}>
            {locationCount > 0
              ? t("admin.sidebar.managingLocations", { count: locationCount })
              : t("admin.sidebar.adminPanel")}
          </ThemedText>
        </View>
      </View>

      <View style={[styles.divider, { backgroundColor: colors.border }]} />

      <View style={styles.nav}>
        {navSections.map(({ heading, items }) => (
          <View key={heading} style={styles.navSection}>
            <ThemedText style={[styles.navHeading, { color: colors.muted }]}>
              {heading.toUpperCase()}
            </ThemedText>
            {items
              .filter((item) => !item.capability || can(item.capability))
              .map(({ id, label, icon, href, match }) => {
                const active = match(pathname);
                const showBadge = id === "notifications" && unreadNotifCount > 0;
                return (
                  <Pressable
                    key={id}
                    onPress={() => router.push(href)}
                    accessibilityRole="link"
                    accessibilityLabel={
                      showBadge
                        ? t("admin.sidebar.nav.unreadLabel", { label, count: unreadNotifCount })
                        : label
                    }
                    accessibilityState={{ selected: active }}
                    aria-current={active ? "page" : undefined}
                    style={(state) => [
                      styles.navItem,
                      active
                        ? { backgroundColor: activeBg }
                        : (state as { hovered?: boolean }).hovered && { backgroundColor: hoverBg },
                      { cursor: "pointer" } as const,
                    ]}
                  >
                    <View style={styles.navIcon}>
                      <Icon name={icon} size="lg" color={active ? PRIMARY : colors.muted} />
                      {showBadge && (
                        <View style={[styles.navBadge, { backgroundColor: PRIMARY }]}>
                          <ThemedText style={styles.navBadgeText}>
                            {unreadNotifCount > 99 ? "99+" : String(unreadNotifCount)}
                          </ThemedText>
                        </View>
                      )}
                    </View>
                    <ThemedText
                      style={[
                        styles.navLabel,
                        active ? { color: PRIMARY, fontWeight: "700" } : { color: colors.muted },
                      ]}
                    >
                      {label}
                    </ThemedText>
                    {active && (
                      <View
                        style={[styles.activeBar, { backgroundColor: PRIMARY }]}
                        pointerEvents="none"
                      />
                    )}
                  </Pressable>
                );
              })}
          </View>
        ))}
      </View>

      <View style={styles.spacer} />

      <View style={[styles.divider, { backgroundColor: colors.border }]} />

      <View style={styles.footer}>
        <View style={styles.languageSwitcher}>
          <LanguageSwitcher />
        </View>

        {user && (
          <View style={styles.identity} testID="sidebar-identity">
            <ThemedText style={styles.identityName} numberOfLines={1}>
              {user.displayName ?? user.email}
            </ThemedText>
            <View style={[styles.roleBadge, { backgroundColor: hexToRgba(PRIMARY, 0.12) }]}>
              <ThemedText style={[styles.roleBadgeText, { color: PRIMARY }]}>
                {roleDisplayLabel(user.role, t)}
              </ThemedText>
            </View>
          </View>
        )}
        <Pressable
          onPress={() => router.push("/")}
          accessibilityRole="link"
          accessibilityLabel={t("admin.sidebar.backToSite")}
          style={(state) => [
            styles.footerItem,
            (state as { hovered?: boolean }).hovered && { backgroundColor: hoverBg },
          ]}
        >
          <Icon name="arrow-back-outline" size={15} color={colors.muted} />
          <ThemedText style={[styles.footerText, { color: colors.muted }]}>
            {t("admin.sidebar.backToSite")}
          </ThemedText>
        </Pressable>
        <Pressable
          style={(state) => [
            styles.footerItem,
            (state as { hovered?: boolean }).hovered && { backgroundColor: hoverBg },
          ]}
          onPress={toggle}
          accessibilityRole="button"
          accessibilityLabel={
            isDark
              ? t("admin.sidebar.themeToggle.switchToLight")
              : t("admin.sidebar.themeToggle.switchToDark")
          }
        >
          <Icon name={isDark ? "sunny-outline" : "moon-outline"} size={15} color={colors.muted} />
          <ThemedText style={[styles.footerText, { color: colors.muted }]}>
            {isDark
              ? t("admin.sidebar.themeToggle.lightMode")
              : t("admin.sidebar.themeToggle.darkMode")}
          </ThemedText>
        </Pressable>
        <Pressable
          style={(state) => [
            styles.footerItem,
            (state as { hovered?: boolean }).hovered && { backgroundColor: hoverBg },
          ]}
          onPress={handleLogout}
          accessibilityRole="button"
          accessibilityLabel={t("admin.sidebar.logOut")}
        >
          <Icon name="log-out-outline" size={15} color={colors.muted} />
          <ThemedText style={[styles.footerText, { color: colors.muted }]}>
            {t("admin.sidebar.logOut")}
          </ThemedText>
        </Pressable>
      </View>
    </ThemedView>
  );
}
