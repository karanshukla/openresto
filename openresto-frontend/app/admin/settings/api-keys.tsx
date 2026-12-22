import { Redirect, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { SettingsPage, useSettingsPalette } from "@/components/admin/settings/SettingsPage";
import { ApiKeysCard } from "@/components/admin/settings/ApiKeysCard";
import { ApiKeyUsageCard } from "@/components/admin/settings/ApiKeyUsageCard";
import { PluginsCard } from "@/components/admin/settings/PluginsCard";
import {
  SettingsTabBar,
  SettingsTabPanel,
  type SettingsTab,
} from "@/components/admin/settings/SettingsTabs";
import PageLoader from "@/components/common/PageLoader";
import { useAuth, useCan } from "@/context/AuthContext";
import { useSettingsTab } from "@/hooks/use-settings-tab";

const INTEGRATION_TABS = ["keys", "plugins"] as const;
type IntegrationTab = (typeof INTEGRATION_TABS)[number];

export default function ApiKeysSettingsScreen() {
  const { t } = useTranslation();
  const palette = useSettingsPalette();
  const { status } = useAuth();
  // The API refuses these calls for a Manager, so the route is a dead end rather than a
  // disabled screen. The sidebar hides the entry too; this catches a typed-in URL.
  const canManageApiKeys = useCan("manage:api-keys");
  const canManagePlugins = useCan("manage:plugins");
  const { tab: requestedTab } = useLocalSearchParams<{ tab?: string }>();
  const [tab, selectTab] = useSettingsTab("integrations:tab", INTEGRATION_TABS, requestedTab);

  // An unresolved session has no role yet, so waiting is the difference between an Owner
  // landing here and an Owner being bounced to Account on a cold load.
  if (status === "loading") return <PageLoader />;
  if (!canManageApiKeys || !canManagePlugins) return <Redirect href="/admin/settings/account" />;

  const tabs: SettingsTab<IntegrationTab>[] = [
    { id: "keys", label: t("admin.settings.apiKeysRoute.tabs.keys"), icon: "key-outline" },
    {
      id: "plugins",
      label: t("admin.settings.apiKeysRoute.tabs.plugins"),
      icon: "extension-puzzle-outline",
    },
  ];

  return (
    <SettingsPage
      title={t("admin.settings.apiKeysRoute.title")}
      subtitle={t("admin.settings.apiKeysRoute.subtitle")}
      tabs={
        <SettingsTabBar
          label={t("admin.settings.apiKeysRoute.tabs.label")}
          tabs={tabs}
          active={tab}
          onSelect={selectTab}
          testIDPrefix="integrations"
        />
      }
    >
      <SettingsTabPanel
        label={tabs[0].label}
        active={tab === "keys"}
        testID="integrations-panel-keys"
      >
        <ApiKeysCard {...palette} />
        <ApiKeyUsageCard {...palette} />
      </SettingsTabPanel>
      <SettingsTabPanel
        label={tabs[1].label}
        active={tab === "plugins"}
        testID="integrations-panel-plugins"
      >
        <PluginsCard {...palette} />
      </SettingsTabPanel>
    </SettingsPage>
  );
}
