import { useEffect, useState } from "react";
import { Platform, Switch, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Button from "@/components/common/Button";
import { ButtonRow } from "@/components/common/ButtonRow";
import Input from "@/components/common/Input";
import { ModalCard } from "@/components/common/ModalCard";
import Select, { type SelectOption } from "@/components/common/Select";
import { Icon } from "@/components/common/Icon";
import { useAppTheme } from "@/hooks/use-app-theme";
import { theme } from "@/theme/theme";
import {
  adminImportPluginManifest,
  adminValidatePluginManifest,
  type PluginCatalogItemDto,
  type PluginCredentialsDto,
  type PluginManifestDto,
} from "@/api/plugins";
import { PluginConfigFields, buildDefaultConfig, serializeConfigDraft } from "./PluginConfigFields";
import { styles as settingsStyles } from "./settings.styles";
import { styles } from "./PluginsCard.styles";

const ALL_LOCATIONS = "__all__";

export function PluginImportModal({
  visible,
  catalogItem,
  locationOptions,
  borderColor,
  mutedColor,
  onInstalled,
  onDismiss,
}: {
  visible: boolean;
  catalogItem: PluginCatalogItemDto | null;
  locationOptions: SelectOption[];
  borderColor: string;
  mutedColor: string;
  onInstalled: (credentials: PluginCredentialsDto) => void;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  const { primaryColor } = useAppTheme();

  const [manifestJson, setManifestJson] = useState("");
  const [validated, setValidated] = useState<PluginManifestDto | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [validationWarnings, setValidationWarnings] = useState<string[]>([]);
  const [displayName, setDisplayName] = useState("");
  const [restaurantId, setRestaurantId] = useState(ALL_LOCATIONS);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [includeGuestPii, setIncludeGuestPii] = useState(false);
  const [configValues, setConfigValues] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setSubmitError(null);
    setValidationErrors([]);
    setValidationWarnings([]);
    setWebhookUrl("");
    setRestaurantId(ALL_LOCATIONS);

    if (catalogItem) {
      const m = catalogItem.manifest;
      const requestsPii = m.scopes.some((s) => s.resource === "guests");
      setManifestJson("");
      setValidated(m);
      setDisplayName(m.name);
      setIncludeGuestPii(requestsPii);
      setConfigValues(buildDefaultConfig(m.configSchema));
      if (requestsPii) {
        setValidationWarnings([t("admin.settings.plugins.importModal.piiWarning")]);
      }
    } else {
      setManifestJson("");
      setValidated(null);
      setDisplayName("");
      setIncludeGuestPii(false);
      setConfigValues({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, catalogItem]);

  const handleValidate = async (raw?: string) => {
    const source = raw ?? manifestJson;
    if (!source.trim()) {
      setValidationErrors([t("admin.settings.plugins.importModal.manifestRequired")]);
      setValidated(null);
      return;
    }
    setBusy(true);
    setSubmitError(null);
    const res = await adminValidatePluginManifest(source);
    setBusy(false);
    if (!res.ok) {
      setValidationErrors([res.message]);
      setValidated(null);
      return;
    }
    if (!res.data.valid || !res.data.manifest) {
      setValidationErrors(res.data.errors);
      setValidationWarnings(res.data.warnings);
      setValidated(null);
      return;
    }
    setValidationErrors([]);
    setValidationWarnings(res.data.warnings);
    setValidated(res.data.manifest);
    setDisplayName(res.data.manifest.name);
    setIncludeGuestPii(res.data.includesGuestPii);
    setConfigValues(buildDefaultConfig(res.data.manifest.configSchema));
  };

  const handleFilePickWeb = () => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const text = typeof reader.result === "string" ? reader.result : "";
        setManifestJson(text);
        void handleValidate(text);
      };
      reader.readAsText(file);
    };
    input.click();
  };

  const handleInstall = async () => {
    if (!validated) return;
    if (validated.transport === "webhook" && !webhookUrl.trim()) {
      setSubmitError(t("admin.settings.plugins.webhookUrlRequired"));
      return;
    }
    setBusy(true);
    setSubmitError(null);
    const res = await adminImportPluginManifest({
      catalogId: catalogItem ? catalogItem.manifest.id : undefined,
      manifestJson: catalogItem ? undefined : manifestJson,
      name: displayName.trim() || validated.name,
      restaurantId: restaurantId === ALL_LOCATIONS ? null : Number(restaurantId),
      includeGuestPii,
      webhookUrl: validated.transport === "webhook" ? webhookUrl.trim() : undefined,
      config:
        validated.configSchema.length > 0
          ? serializeConfigDraft(validated.configSchema, configValues)
          : undefined,
    });
    setBusy(false);
    if (!res.ok) {
      setSubmitError(res.message);
      return;
    }
    onInstalled(res.data);
  };

  return (
    <ModalCard
      visible={visible}
      title={
        catalogItem
          ? t("admin.settings.plugins.importModal.catalogTitle", {
              name: catalogItem.manifest.name,
            })
          : t("admin.settings.plugins.importModal.title")
      }
      onDismiss={onDismiss}
      testID="plugin-import-modal"
    >
      {!catalogItem && (
        <View style={{ gap: 8 }}>
          <ThemedText style={[styles.metaText, { color: mutedColor }]}>
            {t("admin.settings.plugins.importModal.subtitle")}
          </ThemedText>
          <Input
            value={manifestJson}
            onChangeText={(text) => {
              setManifestJson(text);
              setValidated(null);
            }}
            placeholder={t("admin.settings.plugins.importModal.jsonPlaceholder")}
            multiline
            numberOfLines={6}
            testID="plugin-manifest-input"
          />
          <ButtonRow align="start">
            <Button
              variant="secondary"
              size="sm"
              loading={busy}
              onPress={() => void handleValidate()}
              testID="plugin-manifest-validate-btn"
            >
              {t("admin.settings.plugins.importModal.validateButton")}
            </Button>
            {Platform.OS === "web" && (
              <Button variant="ghost" size="sm" tone="neutral" onPress={handleFilePickWeb}>
                {t("admin.settings.plugins.importModal.uploadFileButton")}
              </Button>
            )}
          </ButtonRow>
        </View>
      )}

      {validationErrors.length > 0 && (
        <View style={{ gap: 4 }}>
          {validationErrors.map((err, i) => (
            <ThemedText key={i} style={{ fontSize: 12, color: theme.colors.error }}>
              • {err}
            </ThemedText>
          ))}
        </View>
      )}

      {validated && (
        <View style={{ gap: 12 }}>
          <View
            style={{
              padding: 10,
              borderRadius: theme.borderRadius.md,
              borderWidth: 1,
              borderColor,
              gap: 6,
            }}
          >
            <View style={styles.headerRow}>
              <ThemedText style={{ fontWeight: "700", fontSize: 14 }}>{validated.name}</ThemedText>
              <View style={[styles.badge, { backgroundColor: `${primaryColor}1A` }]}>
                <ThemedText style={[styles.badgeText, { color: primaryColor }]}>
                  v{validated.version}
                </ThemedText>
              </View>
              <View style={[styles.badge, { backgroundColor: `${mutedColor}1A` }]}>
                <ThemedText style={[styles.badgeText, { color: mutedColor }]}>
                  {validated.transport === "pull"
                    ? t("admin.settings.plugins.transportPull")
                    : t("admin.settings.plugins.transportWebhook")}
                </ThemedText>
              </View>
            </View>
            {validated.description && (
              <ThemedText style={[styles.metaText, { color: mutedColor }]}>
                {validated.description}
              </ThemedText>
            )}
            <View style={styles.chipRow}>
              {validated.events.map((ev) => (
                <View key={ev} style={[styles.badge, { backgroundColor: `${mutedColor}1A` }]}>
                  <ThemedText style={[styles.badgeText, { color: mutedColor }]}>{ev}</ThemedText>
                </View>
              ))}
            </View>
            <View style={styles.chipRow}>
              {validated.scopes.map((s) => (
                <View
                  key={`${s.resource}:${s.access}`}
                  style={[styles.badge, { backgroundColor: `${primaryColor}14` }]}
                >
                  <ThemedText style={[styles.badgeText, { color: primaryColor }]}>
                    {s.resource}:{s.access}
                  </ThemedText>
                </View>
              ))}
            </View>
          </View>

          {validationWarnings.length > 0 && (
            <View
              style={{
                flexDirection: "row",
                gap: 8,
                padding: 10,
                borderRadius: theme.borderRadius.md,
                borderWidth: 1,
                borderColor: theme.colors.warning,
                backgroundColor: `${theme.colors.warning}14`,
              }}
            >
              <Icon name="warning-outline" size="sm" color={theme.colors.warning} />
              <View style={{ flex: 1, gap: 2 }}>
                {validationWarnings.map((w, i) => (
                  <ThemedText key={i} style={{ fontSize: 12 }}>
                    {w}
                  </ThemedText>
                ))}
              </View>
            </View>
          )}

          <View style={settingsStyles.field}>
            <ThemedText style={settingsStyles.fieldLabel}>
              {t("admin.settings.plugins.nameLabel")}
            </ThemedText>
            <Input value={displayName} onChangeText={setDisplayName} />
          </View>

          <View style={settingsStyles.field}>
            <ThemedText style={settingsStyles.fieldLabel}>
              {t("admin.settings.plugins.locationLabel")}
            </ThemedText>
            <Select
              options={locationOptions}
              selectedValue={restaurantId}
              onSelect={(v) => setRestaurantId(String(v))}
            />
          </View>

          {validated.transport === "webhook" && (
            <View style={settingsStyles.field}>
              <ThemedText style={settingsStyles.fieldLabel}>
                {t("admin.settings.plugins.webhookUrlLabel")}
              </ThemedText>
              <Input
                value={webhookUrl}
                onChangeText={setWebhookUrl}
                placeholder="https://example.com/webhooks/openresto"
              />
            </View>
          )}

          <PluginConfigFields
            schema={validated.configSchema}
            values={configValues}
            onChange={(key, value) => setConfigValues((prev) => ({ ...prev, [key]: value }))}
            mutedColor={mutedColor}
          />

          <View style={styles.filterRow}>
            <View style={{ flex: 1 }}>
              <ThemedText style={settingsStyles.fieldLabel}>
                {t("admin.settings.plugins.includeGuestPiiLabel")}
              </ThemedText>
              <ThemedText style={[styles.metaText, { color: mutedColor }]}>
                {t("admin.settings.plugins.includeGuestPiiHint")}
              </ThemedText>
            </View>
            <Switch value={includeGuestPii} onValueChange={setIncludeGuestPii} />
          </View>
        </View>
      )}

      {submitError && (
        <ThemedText style={{ fontSize: 12, color: theme.colors.error }}>{submitError}</ThemedText>
      )}

      <ButtonRow align="end">
        <Button variant="secondary" tone="neutral" size="md" onPress={onDismiss}>
          {t("common.actions.cancel")}
        </Button>
        <Button
          variant="primary"
          size="md"
          disabled={!validated || busy}
          loading={busy}
          onPress={() => void handleInstall()}
          testID="plugin-import-submit-btn"
        >
          {t("admin.settings.plugins.installSubmit")}
        </Button>
      </ButtonRow>
    </ModalCard>
  );
}
