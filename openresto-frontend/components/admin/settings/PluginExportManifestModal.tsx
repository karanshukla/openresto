import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Button from "@/components/common/Button";
import { ButtonRow } from "@/components/common/ButtonRow";
import { ModalCard } from "@/components/common/ModalCard";
import { theme } from "@/theme/theme";
import { copyToClipboard } from "./clipboard";
import { styles } from "./PluginsCard.styles";

export function PluginExportManifestModal({
  exportedManifest,
  borderColor,
  mutedColor,
  surface2,
  onDismiss,
}: {
  exportedManifest: { name: string; json: string } | null;
  borderColor: string;
  mutedColor: string;
  surface2: string;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  const [copiedExport, setCopiedExport] = useState(false);

  useEffect(() => {
    setCopiedExport(false);
  }, [exportedManifest]);

  return (
    <ModalCard
      visible={exportedManifest !== null}
      title={t("admin.settings.plugins.exportModalTitle", {
        name: exportedManifest?.name ?? "",
      })}
      onDismiss={onDismiss}
      dismissLabel={t("common.actions.close")}
      testID="plugin-export-manifest-modal"
    >
      {exportedManifest && (
        <View style={{ gap: 10 }}>
          <ThemedText style={[styles.metaText, { color: mutedColor }]}>
            {t("admin.settings.plugins.exportModalHint")}
          </ThemedText>
          <View
            style={{
              padding: 10,
              borderRadius: theme.borderRadius.md,
              borderWidth: 1,
              borderColor,
              backgroundColor: surface2,
            }}
          >
            <ThemedText
              style={{
                fontSize: 11,
                fontFamily: Platform.OS === "web" ? "monospace" : undefined,
              }}
              selectable
              testID="plugin-export-manifest-json"
            >
              {exportedManifest.json}
            </ThemedText>
          </View>
          {Platform.OS === "web" && (
            <ButtonRow align="start">
              <Button
                variant="secondary"
                size="sm"
                tone="neutral"
                icon={copiedExport ? "checkmark" : "copy-outline"}
                onPress={async () => {
                  const ok = await copyToClipboard(exportedManifest.json);
                  if (ok) setCopiedExport(true);
                }}
              >
                {copiedExport
                  ? t("admin.settings.apiKeys.secretModal.copiedButton")
                  : t("admin.settings.apiKeys.secretModal.copyButton")}
              </Button>
            </ButtonRow>
          )}
        </View>
      )}
    </ModalCard>
  );
}
