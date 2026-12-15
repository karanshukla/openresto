import { Switch, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import { RowTextButton } from "@/components/common/RowTextButton";
import { theme } from "@/theme/theme";
import { fmtDate } from "@/utils/formatters";
import type { PluginDto } from "@/api/plugins";
import { styles as settingsStyles } from "./settings.styles";
import { styles } from "./PluginsCard.styles";

const ONLINE_THRESHOLD_MS = 90_000;

function isPluginOnline(plugin: PluginDto): boolean {
  return (
    plugin.lastSeenAt != null &&
    Date.now() - new Date(plugin.lastSeenAt).getTime() < ONLINE_THRESHOLD_MS
  );
}

export function PluginItemRow({
  plugin,
  busy,
  borderColor,
  mutedColor,
  primaryColor,
  surface2,
  onToggleEnabled,
  onConfigure,
  onTest,
  onOpenDeliveries,
  onExportManifest,
  onRotate,
  onUninstall,
}: {
  plugin: PluginDto;
  busy: boolean;
  borderColor: string;
  mutedColor: string;
  primaryColor: string;
  surface2: string;
  onToggleEnabled: (plugin: PluginDto, enabled: boolean) => void;
  onConfigure: (plugin: PluginDto) => void;
  onTest: (plugin: PluginDto) => void;
  onOpenDeliveries: (plugin: PluginDto) => void;
  onExportManifest: (plugin: PluginDto) => void;
  onRotate: (plugin: PluginDto) => void;
  onUninstall: (plugin: PluginDto) => void;
}) {
  const { t } = useTranslation();
  const online = isPluginOnline(plugin);
  const configEntries = plugin.config ? Object.entries(plugin.config) : [];

  return (
    <View
      style={[
        settingsStyles.tile,
        styles.pluginTile,
        { borderColor, backgroundColor: surface2 },
        !plugin.enabled && styles.disabledRow,
      ]}
    >
      <View style={settingsStyles.tileCopy}>
        <View style={styles.headerRow}>
          <ThemedText style={settingsStyles.tileTitle}>{plugin.name}</ThemedText>
          <View style={[styles.badge, { backgroundColor: `${primaryColor}1A` }]}>
            <ThemedText style={[styles.badgeText, { color: primaryColor }]}>
              {plugin.transport === "pull"
                ? t("admin.settings.plugins.transportPull")
                : t("admin.settings.plugins.transportWebhook")}
            </ThemedText>
          </View>
          {plugin.manifestId && (
            <View style={[styles.badge, { backgroundColor: `${mutedColor}1A` }]}>
              <ThemedText style={[styles.badgeText, { color: mutedColor }]}>
                {plugin.manifestId}
                {plugin.manifestVersion ? ` v${plugin.manifestVersion}` : ""}
              </ThemedText>
            </View>
          )}
          {plugin.autoPausedAt && (
            <View style={[styles.badge, { backgroundColor: `${theme.colors.error}1A` }]}>
              <ThemedText style={[styles.badgeText, { color: theme.colors.error }]}>
                {t("admin.settings.plugins.autoPausedBadge")}
              </ThemedText>
            </View>
          )}
          {plugin.transport === "pull" && (
            <View
              style={[
                styles.badge,
                {
                  backgroundColor: online ? `${theme.colors.success}1A` : `${mutedColor}22`,
                },
              ]}
            >
              <ThemedText
                style={[styles.badgeText, { color: online ? theme.colors.success : mutedColor }]}
              >
                {online
                  ? t("admin.settings.plugins.statusOnline")
                  : t("admin.settings.plugins.statusOffline")}
              </ThemedText>
            </View>
          )}
        </View>

        {plugin.description && (
          <ThemedText style={[styles.metaText, { color: mutedColor }]}>
            {plugin.description}
          </ThemedText>
        )}

        <View style={styles.metaRow}>
          <ThemedText style={[styles.metaText, { color: mutedColor }]}>
            {plugin.restaurantName ?? t("admin.settings.plugins.allLocations")}
          </ThemedText>
          {plugin.apiKeyPrefix && (
            <ThemedText style={[styles.metaText, { color: mutedColor }]}>
              {plugin.apiKeyPrefix}…
            </ThemedText>
          )}
          <ThemedText style={[styles.metaText, { color: mutedColor }]}>
            {t("admin.settings.plugins.deliveryCounts", {
              pending: plugin.counts.pending,
              problems: plugin.counts.problems,
            })}
          </ThemedText>
          {plugin.lastSeenAt && (
            <ThemedText style={[styles.metaText, { color: mutedColor }]}>
              {t("admin.settings.plugins.lastSeen", {
                date: fmtDate(new Date(plugin.lastSeenAt)),
              })}
            </ThemedText>
          )}
        </View>

        {configEntries.length > 0 && (
          <View style={styles.chipRow}>
            {configEntries.map(([k, v]) => (
              <View key={k} style={[styles.badge, { backgroundColor: `${primaryColor}12` }]}>
                <ThemedText style={[styles.badgeText, { color: primaryColor }]}>
                  {k}: {String(v)}
                </ThemedText>
              </View>
            ))}
          </View>
        )}

        <View style={styles.chipRow}>
          {plugin.events.map((ev) => (
            <View key={ev} style={[styles.badge, { backgroundColor: `${mutedColor}1A` }]}>
              <ThemedText style={[styles.badgeText, { color: mutedColor }]}>{ev}</ThemedText>
            </View>
          ))}
        </View>

        <View style={styles.actions}>
          <Switch
            value={plugin.enabled}
            disabled={busy}
            onValueChange={(next) => onToggleEnabled(plugin, next)}
            accessibilityLabel={t("admin.settings.plugins.toggleEnabledLabel", {
              name: plugin.name,
            })}
          />
          <RowTextButton
            label={t("admin.settings.plugins.configureButton")}
            color={primaryColor}
            onPress={() => onConfigure(plugin)}
            disabled={busy}
          />
          <RowTextButton
            label={t("admin.settings.plugins.testButton")}
            color={primaryColor}
            onPress={() => onTest(plugin)}
            disabled={busy}
          />
          <RowTextButton
            label={t("admin.settings.plugins.deliveriesButton")}
            color={primaryColor}
            onPress={() => onOpenDeliveries(plugin)}
            disabled={busy}
          />
          <RowTextButton
            label={t("admin.settings.plugins.exportManifestButton")}
            color={mutedColor}
            onPress={() => onExportManifest(plugin)}
            disabled={busy}
          />
          <RowTextButton
            label={t("admin.settings.plugins.rotateButton")}
            color={mutedColor}
            onPress={() => onRotate(plugin)}
            disabled={busy}
          />
          <RowTextButton
            label={t("admin.settings.plugins.uninstallButton")}
            color={theme.colors.error}
            onPress={() => onUninstall(plugin)}
            disabled={busy}
          />
        </View>
      </View>
    </View>
  );
}
