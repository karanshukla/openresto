import { Pressable, ScrollView, View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import { Icon, type IconName } from "@/components/common/Icon";
import LanguageSwitcher from "@/components/common/LanguageSwitcher";
import { phoneNavItems } from "@/components/layout/adminNav";
import { roleDisplayLabel } from "@/constants/roles";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { useAdminPhone } from "@/hooks/use-admin-phone";
import { useAppTheme } from "@/hooks/use-app-theme";
import { useUnreadNotifications } from "@/hooks/use-unread-notifications";
import { styles } from "@/styles/admin/more.styles";

/**
 * What the phone tab bar has no room for. A wider screen has all of it in the sidebar.
 *
 * @see [more.test.tsx](../../tests/app/admin/more.test.tsx) — pins the rows and the redirect.
 */
export default function AdminMoreScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const isPhone = useAdminPhone();
  const { colors, isDark, primaryColor } = useAppTheme();
  const { toggle } = useTheme();
  const { user, signOut } = useAuth();
  const unread = useUnreadNotifications();

  if (!isPhone) return <Redirect href="/admin/dashboard" />;

  const logOut = async () => {
    await signOut();
    router.replace("/admin/login");
  };

  const row = (
    key: string,
    icon: IconName,
    label: string,
    onPress: () => void,
    { role = "button", count = 0 }: { role?: "button" | "link"; count?: number } = {}
  ) => (
    <Pressable
      key={key}
      testID={`more-${key}`}
      onPress={onPress}
      accessibilityRole={role}
      accessibilityLabel={count > 0 ? t("admin.sidebar.nav.unreadLabel", { label, count }) : label}
      style={[styles.row, { borderTopColor: colors.border }]}
    >
      <Icon name={icon} size="lg" color={colors.muted} />
      <ThemedText style={styles.rowLabel}>{label}</ThemedText>
      {count > 0 && (
        <ThemedText style={[styles.count, { color: primaryColor }]}>{count}</ThemedText>
      )}
    </Pressable>
  );

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <ThemedText type="h1">{t("admin.sidebar.nav.items.more")}</ThemedText>

      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {user && (
          <View style={styles.identity}>
            <ThemedText style={styles.name} numberOfLines={1}>
              {user.displayName ?? user.email}
            </ThemedText>
            <ThemedText style={[styles.role, { color: colors.muted }]}>
              {roleDisplayLabel(user.role, t)}
            </ThemedText>
          </View>
        )}
        {phoneNavItems(t, "more").map(({ id, icon, label, href }) =>
          row(id, icon, label, () => router.push(href), {
            role: "link",
            count: id === "notifications" ? unread : 0,
          })
        )}
        {row(
          "theme",
          isDark ? "sunny-outline" : "moon-outline",
          isDark
            ? t("admin.sidebar.themeToggle.lightMode")
            : t("admin.sidebar.themeToggle.darkMode"),
          toggle
        )}
        {row("site", "arrow-back-outline", t("admin.sidebar.backToSite"), () => router.push("/"), {
          role: "link",
        })}
        {row("log-out", "log-out-outline", t("admin.sidebar.logOut"), logOut)}
      </View>

      <LanguageSwitcher />
    </ScrollView>
  );
}
