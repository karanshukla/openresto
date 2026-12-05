import { Redirect } from "expo-router";

/** Plugins now lives alongside API keys on the combined API & Plugins page. */
export default function PluginsSettingsScreen() {
  return <Redirect href="/admin/settings/api-keys" />;
}
