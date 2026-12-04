import { Redirect } from "expo-router";
import { useTranslation } from "react-i18next";
import { SettingsPage, useSettingsPalette } from "@/components/admin/settings/SettingsPage";
import { PluginsCard } from "@/components/admin/settings/PluginsCard";
import PageLoader from "@/components/common/PageLoader";
import { useAuth, useCan } from "@/context/AuthContext";

export default function PluginsSettingsScreen() {
  const { t } = useTranslation();
  const palette = useSettingsPalette();
  const { status } = useAuth();
  const canManagePlugins = useCan("manage:plugins");

  if (status === "loading") return <PageLoader />;
  if (!canManagePlugins) return <Redirect href="/admin/settings/account" />;

  return (
    <SettingsPage
      title={t("admin.settings.pluginsRoute.title")}
      subtitle={t("admin.settings.pluginsRoute.subtitle")}
    >
      <PluginsCard {...palette} />
    </SettingsPage>
  );
}
