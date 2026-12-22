import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Button from "@/components/common/Button";
import { theme } from "@/theme/theme";
import type { PluginCatalogItemDto } from "@/api/plugins";
import { styles as settingsStyles } from "./settings.styles";
import { styles } from "./PluginsCard.styles";

export function PluginCatalogSection({
  catalog,
  borderColor,
  mutedColor,
  primaryColor,
  surface2,
  onSelectInstall,
}: {
  catalog: PluginCatalogItemDto[];
  borderColor: string;
  mutedColor: string;
  primaryColor: string;
  surface2: string;
  onSelectInstall: (item: PluginCatalogItemDto) => void;
}) {
  const { t } = useTranslation();
  if (catalog.length === 0) return null;

  return (
    <View style={{ gap: 8 }} testID="plugin-catalog-section">
      <ThemedText style={settingsStyles.fieldLabel}>
        {t("admin.settings.plugins.catalogTitle")}
      </ThemedText>
      <ThemedText style={[styles.metaText, { color: mutedColor }]}>
        {t("admin.settings.plugins.catalogSubtitle")}
      </ThemedText>
      <View style={styles.list}>
        {catalog.map((item) => (
          <View
            key={item.manifest.id}
            style={[
              settingsStyles.tile,
              styles.pluginTile,
              { borderColor, backgroundColor: surface2 },
            ]}
            testID={`catalog-plugin-${item.manifest.id}`}
          >
            <View style={settingsStyles.tileCopy}>
              <View style={styles.headerRow}>
                <ThemedText style={settingsStyles.tileTitle}>{item.manifest.name}</ThemedText>
                <View style={[styles.badge, { backgroundColor: `${primaryColor}1A` }]}>
                  <ThemedText style={[styles.badgeText, { color: primaryColor }]}>
                    {t("admin.settings.plugins.builtInBadge")}
                  </ThemedText>
                </View>
                <View style={[styles.badge, { backgroundColor: `${mutedColor}1A` }]}>
                  <ThemedText style={[styles.badgeText, { color: mutedColor }]}>
                    {item.manifest.transport === "pull"
                      ? t("admin.settings.plugins.transportPull")
                      : t("admin.settings.plugins.transportWebhook")}
                  </ThemedText>
                </View>
                {item.installedCount > 0 && (
                  <View style={[styles.badge, { backgroundColor: `${theme.colors.success}1A` }]}>
                    <ThemedText style={[styles.badgeText, { color: theme.colors.success }]}>
                      {t("admin.settings.plugins.installedCountBadge", {
                        count: item.installedCount,
                      })}
                    </ThemedText>
                  </View>
                )}
              </View>
              {item.manifest.description && (
                <ThemedText style={[styles.metaText, { color: mutedColor }]}>
                  {item.manifest.description}
                </ThemedText>
              )}
              <View style={styles.actions}>
                <Button
                  variant="primary"
                  size="sm"
                  onPress={() => onSelectInstall(item)}
                  accessibilityLabel={t("admin.settings.plugins.catalogInstallLabel", {
                    name: item.manifest.name,
                  })}
                  testID={`catalog-install-${item.manifest.id}`}
                >
                  {t("admin.settings.plugins.catalogInstallButton")}
                </Button>
              </View>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}
