import { useEffect, useRef, useState } from "react";
import { Platform, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Button from "@/components/common/Button";
import { Icon } from "@/components/common/Icon";
import { ModalCard } from "@/components/common/ModalCard";
import { useAppTheme } from "@/hooks/use-app-theme";
import { theme } from "@/theme/theme";
import type { PluginCredentialsDto } from "@/api/plugins";
import { COPY_CONFIRMATION_MS, copyToClipboard } from "./clipboard";
import { styles } from "./ApiKeySecretModal.styles";

type CopyTarget = "apiKey" | "webhookSecret" | "configSnippet";

function buildPullConfigSnippet(credentials: PluginCredentialsDto): string {
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "https://reservations.example.org";
  const alias =
    typeof credentials.plugin.config?.printerAlias === "string" &&
    credentials.plugin.config.printerAlias.trim().length > 0
      ? credentials.plugin.config.printerAlias.trim()
      : "bar";
  return JSON.stringify(
    {
      server: origin,
      printers: {
        [alias]: {
          address: "192.168.1.50:9100",
          cut: true,
          paperWidthMm: 80,
        },
      },
      stateDir: "/var/lib/openresto-print-agent",
      tokenFile: "/run/credentials/openresto-print-agent.service/token",
    },
    null,
    2
  );
}

export function PluginCredentialsModal({
  visible,
  credentials,
  onDismiss,
}: {
  visible: boolean;
  credentials: PluginCredentialsDto | null;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const [copiedTarget, setCopiedTarget] = useState<CopyTarget | null>(null);
  const [failedTarget, setFailedTarget] = useState<CopyTarget | null>(null);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    },
    []
  );

  if (!credentials) return null;

  const setupSteps = credentials.plugin.manifest?.setupSteps ?? [];
  const showPrinterSnippet =
    credentials.plugin.transport === "pull" &&
    (credentials.plugin.manifestId === "receipt-printer" ||
      typeof credentials.plugin.config?.printerAlias === "string");
  const configSnippet = showPrinterSnippet ? buildPullConfigSnippet(credentials) : null;

  const handleCopy = async (target: CopyTarget, value: string) => {
    const ok = await copyToClipboard(value);
    if (!ok) {
      setCopiedTarget(null);
      setFailedTarget(target);
      return;
    }
    setFailedTarget(null);
    setCopiedTarget(target);
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setCopiedTarget(null), COPY_CONFIRMATION_MS);
  };

  return (
    <ModalCard
      visible={visible}
      title={t("admin.settings.plugins.credentialsModal.title")}
      onDismiss={onDismiss}
      alert
      dismissLabel={t("admin.settings.plugins.credentialsModal.doneButton")}
      testID="plugin-credentials-modal"
    >
      <View
        style={[
          styles.warning,
          { borderColor: theme.colors.warning, backgroundColor: `${theme.colors.warning}14` },
        ]}
      >
        <Icon
          name="warning-outline"
          size="sm"
          color={theme.colors.warning}
          style={styles.warningIcon}
        />
        <ThemedText style={styles.warningText}>
          {t("admin.settings.plugins.credentialsModal.warning")}
        </ThemedText>
      </View>

      <ThemedText style={{ fontSize: 12, fontWeight: "600", color: colors.muted }}>
        {t("admin.settings.plugins.credentialsModal.apiKeyLabel")}
      </ThemedText>
      <View
        style={[
          styles.secretRow,
          { borderColor: colors.border, backgroundColor: colors.surfaceAlt },
        ]}
      >
        <ThemedText style={styles.secretText} selectable testID="plugin-api-key-value">
          {credentials.apiKey}
        </ThemedText>
        {Platform.OS === "web" && (
          <Button
            variant="ghost"
            size="sm"
            tone="neutral"
            icon={copiedTarget === "apiKey" ? "checkmark" : "copy-outline"}
            onPress={() => void handleCopy("apiKey", credentials.apiKey)}
          >
            {copiedTarget === "apiKey"
              ? t("admin.settings.apiKeys.secretModal.copiedButton")
              : t("admin.settings.apiKeys.secretModal.copyButton")}
          </Button>
        )}
      </View>

      {credentials.webhookSecret && (
        <>
          <ThemedText style={{ fontSize: 12, fontWeight: "600", color: colors.muted }}>
            {t("admin.settings.plugins.credentialsModal.webhookSecretLabel")}
          </ThemedText>
          <View
            style={[
              styles.secretRow,
              { borderColor: colors.border, backgroundColor: colors.surfaceAlt },
            ]}
          >
            <ThemedText style={styles.secretText} selectable testID="plugin-webhook-secret-value">
              {credentials.webhookSecret}
            </ThemedText>
            {Platform.OS === "web" && (
              <Button
                variant="ghost"
                size="sm"
                tone="neutral"
                icon={copiedTarget === "webhookSecret" ? "checkmark" : "copy-outline"}
                onPress={() => void handleCopy("webhookSecret", credentials.webhookSecret!)}
              >
                {copiedTarget === "webhookSecret"
                  ? t("admin.settings.apiKeys.secretModal.copiedButton")
                  : t("admin.settings.apiKeys.secretModal.copyButton")}
              </Button>
            )}
          </View>
        </>
      )}

      {configSnippet && (
        <>
          <ThemedText style={{ fontSize: 12, fontWeight: "600", color: colors.muted }}>
            {t("admin.settings.plugins.credentialsModal.agentConfigLabel")}
          </ThemedText>
          <View
            style={[
              styles.secretRow,
              {
                borderColor: colors.border,
                backgroundColor: colors.surfaceAlt,
                alignItems: "flex-start",
              },
            ]}
          >
            <ThemedText style={styles.secretText} selectable>
              {configSnippet}
            </ThemedText>
            {Platform.OS === "web" && (
              <Button
                variant="ghost"
                size="sm"
                tone="neutral"
                icon={copiedTarget === "configSnippet" ? "checkmark" : "copy-outline"}
                onPress={() => void handleCopy("configSnippet", configSnippet)}
              >
                {copiedTarget === "configSnippet"
                  ? t("admin.settings.apiKeys.secretModal.copiedButton")
                  : t("admin.settings.apiKeys.secretModal.copyButton")}
              </Button>
            )}
          </View>
        </>
      )}

      {setupSteps.length > 0 && (
        <View style={{ gap: 4 }}>
          <ThemedText style={{ fontSize: 12, fontWeight: "600", color: colors.muted }}>
            {t("admin.settings.plugins.credentialsModal.setupStepsLabel")}
          </ThemedText>
          {setupSteps.map((step, idx) => (
            <ThemedText key={idx} style={{ fontSize: 12, color: colors.muted }}>
              {idx + 1}. {step}
            </ThemedText>
          ))}
        </View>
      )}

      {failedTarget && (
        <ThemedText style={[styles.copyFailed, { color: theme.colors.error }]}>
          {t("admin.settings.apiKeys.secretModal.copyFailed")}
        </ThemedText>
      )}
    </ModalCard>
  );
}
