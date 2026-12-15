import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import { RowTextButton } from "@/components/common/RowTextButton";
import { theme } from "@/theme/theme";
import { fmtDate } from "@/utils/formatters";
import type { ApiKeyDto } from "@/api/apiKeys";
import { resourceLabel, scopeLabel } from "./apiKeyLabels";
import { styles as settingsStyles } from "./settings.styles";
import { styles } from "./ApiKeysCard.styles";

export function ApiKeyRow({
  apiKey,
  disabled,
  borderColor,
  mutedColor,
  primaryColor,
  surface2,
  onRevoke,
}: {
  apiKey: ApiKeyDto;
  disabled: boolean;
  borderColor: string;
  mutedColor: string;
  primaryColor: string;
  surface2: string;
  onRevoke: (key: ApiKeyDto) => void;
}) {
  const { t } = useTranslation();
  const revoked = !!apiKey.revokedAt;

  return (
    <View
      style={[
        settingsStyles.tile,
        styles.keyTile,
        { backgroundColor: surface2, borderColor },
        revoked && styles.revokedRow,
      ]}
      testID={`api-key-row-${apiKey.id}`}
    >
      <View style={settingsStyles.tileCopy}>
        <ThemedText style={settingsStyles.tileTitle}>{apiKey.name}</ThemedText>
        <ThemedText style={[styles.prefix, { color: mutedColor }]}>
          {t("admin.settings.apiKeys.prefixValue", { prefix: apiKey.prefix })}
        </ThemedText>

        <View style={styles.scopeBadges}>
          {apiKey.scopes.map((s) => (
            <View
              key={`${s.resource}-${s.access}`}
              style={[styles.badge, { backgroundColor: `${primaryColor}14` }]}
            >
              <ThemedText style={[styles.badgeText, { color: primaryColor }]}>
                {t("admin.settings.apiKeys.scopeBadge", {
                  resource: resourceLabel(t, s.resource),
                  access: scopeLabel(t, s.access),
                })}
              </ThemedText>
            </View>
          ))}
        </View>

        <View style={styles.metaRow}>
          <ThemedText style={[styles.metaText, { color: mutedColor }]}>
            {t("admin.settings.apiKeys.createdLabel", {
              date: fmtDate(new Date(apiKey.createdAt)),
            })}
          </ThemedText>
          <ThemedText style={[styles.metaText, { color: mutedColor }]}>
            {apiKey.lastUsedAt
              ? t("admin.settings.apiKeys.lastUsedLabel", {
                  date: fmtDate(new Date(apiKey.lastUsedAt)),
                })
              : t("admin.settings.apiKeys.neverUsedLabel")}
          </ThemedText>
          {apiKey.expiresAt && (
            <ThemedText style={[styles.metaText, { color: mutedColor }]}>
              {t("admin.settings.apiKeys.expiresLabel", {
                date: fmtDate(new Date(apiKey.expiresAt)),
              })}
            </ThemedText>
          )}
          {revoked && (
            <View style={[styles.badge, { backgroundColor: `${theme.colors.error}22` }]}>
              <ThemedText style={[styles.badgeText, { color: theme.colors.error }]}>
                {t("admin.settings.apiKeys.revokedBadge")}
              </ThemedText>
            </View>
          )}
        </View>
      </View>

      <View style={styles.actions}>
        {!revoked && (
          <RowTextButton
            label={t("admin.settings.apiKeys.revoke")}
            icon="ban-outline"
            color={theme.colors.error}
            disabled={disabled}
            accessibilityLabel={t("admin.settings.apiKeys.revokeLabel", {
              name: apiKey.name,
            })}
            onPress={() => onRevoke(apiKey)}
          />
        )}
      </View>
    </View>
  );
}
