import { Redirect } from "expo-router";

/** Plugins is a tab of the API & Plugins page. */
export default function PluginsSettingsScreen() {
  return <Redirect href="/admin/settings/api-keys?tab=plugins" />;
}
