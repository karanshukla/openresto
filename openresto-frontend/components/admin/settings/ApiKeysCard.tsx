import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Button from "@/components/common/Button";
import { ButtonRow } from "@/components/common/ButtonRow";
import ConfirmModal from "@/components/common/ConfirmModal";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { useAppTheme } from "@/hooks/use-app-theme";
import { AnimatedAccordion } from "@/components/common/AnimatedAccordion";
import {
  adminListApiKeys,
  adminRevokeApiKey,
  type ApiKeyDto,
  type CreatedApiKey,
} from "@/api/apiKeys";
import { ApiKeySecretModal } from "./ApiKeySecretModal";
import { ApiKeyRow } from "./ApiKeyRow";
import { ApiKeyCreateForm } from "./ApiKeyCreateForm";
import { styles as settingsStyles } from "./settings.styles";
import { AccordionCardHeader } from "./AccordionCardHeader";
import { styles } from "./ApiKeysCard.styles";

/**
 * Owner-only management of the API keys other services use to call OpenResto on the
 * restaurant's behalf. Rendered behind `useCan("manage:api-keys")`, mirroring `UsersCard` —
 * both hand out access an unaudited service could abuse, so both stay Owner-gated the same way.
 * A key's secret only ever exists in {@link ApiKeySecretModal}'s transient state, immediately
 * after creation; nothing here holds onto it afterwards.
 */
export function ApiKeysCard({
  borderColor,
  mutedColor,
  cardBg,
}: {
  borderColor: string;
  mutedColor: string;
  cardBg: string;
}) {
  const { t } = useTranslation();
  const { isDark, primaryColor } = useAppTheme();
  const surface2 = isDark ? "#252729" : "#f9fafb";

  const [keys, setKeys] = useState<ApiKeyDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = usePersistedState("settings:apiKeys:expanded", true);
  const [showAddForm, setShowAddForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<ApiKeyDto | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [createdKey, setCreatedKey] = useState<CreatedApiKey | null>(null);

  useEffect(() => {
    adminListApiKeys().then((list) => {
      if (list) setKeys(list);
      else setMsg({ text: t("admin.settings.apiKeys.loadFailed"), ok: false });
      setLoading(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRevoke = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    const result = await adminRevokeApiKey(revokeTarget.id);
    setRevoking(false);

    if (!result.ok) {
      setMsg({ text: result.message, ok: false });
      setRevokeTarget(null);
      return;
    }
    const revoked = result.key ?? { ...revokeTarget, revokedAt: new Date().toISOString() };
    setKeys((prev) => prev.map((k) => (k.id === revokeTarget.id ? revoked : k)));
    setMsg({
      text: t("admin.settings.apiKeys.revokedMessage", { name: revokeTarget.name }),
      ok: true,
    });
    setRevokeTarget(null);
  };

  return (
    <View
      style={[settingsStyles.secCard, { backgroundColor: cardBg, borderColor }]}
      testID="api-keys-card"
    >
      <AccordionCardHeader
        icon="key-outline"
        title={t("admin.settings.apiKeys.title")}
        subtitle={
          loading
            ? t("common.status.loading")
            : t("admin.settings.apiKeys.subtitle", { count: keys.length })
        }
        expanded={expanded}
        onToggle={() => setExpanded((v) => !v)}
        primaryColor={primaryColor}
        mutedColor={mutedColor}
      />

      <AnimatedAccordion expanded={expanded}>
        <View style={[settingsStyles.secForm, { borderTopColor: borderColor, gap: 12 }]}>
          {loading ? (
            <ActivityIndicator color={primaryColor} />
          ) : (
            <View style={styles.list}>
              {keys.map((k) => (
                <ApiKeyRow
                  key={k.id}
                  apiKey={k}
                  disabled={busy || revoking}
                  borderColor={borderColor}
                  mutedColor={mutedColor}
                  primaryColor={primaryColor}
                  surface2={surface2}
                  onRevoke={setRevokeTarget}
                />
              ))}

              {msg && (
                <ThemedText style={msg.ok ? settingsStyles.successText : settingsStyles.errorText}>
                  {msg.text}
                </ThemedText>
              )}

              {showAddForm ? (
                <ApiKeyCreateForm
                  busy={busy}
                  onSetBusy={setBusy}
                  onError={(text) => setMsg({ text, ok: false })}
                  onCreated={(key) => {
                    setKeys((prev) => [...prev, key]);
                    setMsg({
                      text: t("admin.settings.apiKeys.createdMessage", { name: key.name }),
                      ok: true,
                    });
                    setShowAddForm(false);
                    setCreatedKey(key);
                  }}
                  onCancel={() => {
                    setShowAddForm(false);
                    setMsg(null);
                  }}
                  borderColor={borderColor}
                  mutedColor={mutedColor}
                  primaryColor={primaryColor}
                />
              ) : (
                <ButtonRow align="start">
                  <Button
                    size="md"
                    icon="add"
                    onPress={() => {
                      setShowAddForm(true);
                      setMsg(null);
                    }}
                  >
                    {t("admin.settings.apiKeys.addKey")}
                  </Button>
                </ButtonRow>
              )}
            </View>
          )}
        </View>
      </AnimatedAccordion>

      <ConfirmModal
        visible={!!revokeTarget}
        title={t("admin.settings.apiKeys.confirmRevokeTitle")}
        message={
          revokeTarget
            ? t("admin.settings.apiKeys.confirmRevokeMessage", { name: revokeTarget.name })
            : ""
        }
        confirmLabel={
          revoking
            ? t("admin.settings.apiKeys.revoking")
            : t("admin.settings.apiKeys.confirmRevokeConfirmLabel")
        }
        destructive
        onConfirm={handleRevoke}
        onCancel={() => setRevokeTarget(null)}
      />

      <ApiKeySecretModal
        visible={!!createdKey}
        secret={createdKey?.secret ?? ""}
        onDismiss={() => setCreatedKey(null)}
      />
    </View>
  );
}

export default ApiKeysCard;
