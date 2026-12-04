import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Button from "@/components/common/Button";
import { ButtonRow } from "@/components/common/ButtonRow";
import Input from "@/components/common/Input";
import { ModalCard } from "@/components/common/ModalCard";
import Select, { type SelectOption } from "@/components/common/Select";
import { useAppTheme } from "@/hooks/use-app-theme";
import { theme } from "@/theme/theme";
import { PLUGIN_EVENTS, adminUpdatePlugin, type PluginDto } from "@/api/plugins";
import { PluginConfigFields, buildDefaultConfig, serializeConfigDraft } from "./PluginConfigFields";
import { styles as settingsStyles } from "./settings.styles";
import { styles } from "./PluginsCard.styles";

const ALL_LOCATIONS = "__all__";

export function PluginConfigModal({
  visible,
  plugin,
  locationOptions,
  borderColor,
  mutedColor,
  onSaved,
  onDismiss,
}: {
  visible: boolean;
  plugin: PluginDto | null;
  locationOptions: SelectOption[];
  borderColor: string;
  mutedColor: string;
  onSaved: (updated: PluginDto) => void;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  const { primaryColor } = useAppTheme();

  const [name, setName] = useState("");
  const [restaurantId, setRestaurantId] = useState(ALL_LOCATIONS);
  const [events, setEvents] = useState<string[]>([]);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [configValues, setConfigValues] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !plugin) return;
    setName(plugin.name);
    setRestaurantId(plugin.restaurantId != null ? String(plugin.restaurantId) : ALL_LOCATIONS);
    setEvents(plugin.events);
    setWebhookUrl(plugin.webhookUrl ?? "");
    setConfigValues(
      plugin.manifest?.configSchema
        ? buildDefaultConfig(plugin.manifest.configSchema, plugin.config)
        : {}
    );
    setError(null);
  }, [visible, plugin]);

  if (!plugin) return null;

  const schema = plugin.manifest?.configSchema ?? [];

  const toggleEvent = (ev: string) => {
    setEvents((prev) => (prev.includes(ev) ? prev.filter((x) => x !== ev) : [...prev, ev]));
  };

  const handleSave = async () => {
    if (!name.trim()) {
      setError(t("admin.settings.plugins.nameRequired"));
      return;
    }
    if (events.length === 0) {
      setError(t("admin.settings.plugins.eventsRequired"));
      return;
    }
    setBusy(true);
    setError(null);
    const res = await adminUpdatePlugin(plugin.id, {
      name: name.trim(),
      restaurantId: restaurantId === ALL_LOCATIONS ? null : Number(restaurantId),
      clearRestaurantScope: restaurantId === ALL_LOCATIONS,
      events,
      webhookUrl: plugin.transport === "webhook" ? webhookUrl.trim() : undefined,
      config: schema.length > 0 ? serializeConfigDraft(schema, configValues) : undefined,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    onSaved(res.data);
  };

  return (
    <ModalCard
      visible={visible}
      title={t("admin.settings.plugins.configModal.title", { name: plugin.name })}
      onDismiss={onDismiss}
      testID="plugin-config-modal"
    >
      <View style={settingsStyles.field}>
        <ThemedText style={settingsStyles.fieldLabel}>
          {t("admin.settings.plugins.nameLabel")}
        </ThemedText>
        <Input value={name} onChangeText={setName} />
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

      {plugin.transport === "webhook" && (
        <View style={settingsStyles.field}>
          <ThemedText style={settingsStyles.fieldLabel}>
            {t("admin.settings.plugins.webhookUrlLabel")}
          </ThemedText>
          <Input value={webhookUrl} onChangeText={setWebhookUrl} />
        </View>
      )}

      {schema.length > 0 && (
        <PluginConfigFields
          schema={schema}
          values={configValues}
          onChange={(key, value) => setConfigValues((prev) => ({ ...prev, [key]: value }))}
          mutedColor={mutedColor}
        />
      )}

      <View>
        <ThemedText style={settingsStyles.fieldLabel}>
          {t("admin.settings.plugins.eventsLabel")}
        </ThemedText>
        <View style={styles.chipRow}>
          {PLUGIN_EVENTS.map((ev) => {
            const selected = events.includes(ev);
            return (
              <Pressable
                key={ev}
                onPress={() => toggleEvent(ev)}
                style={[
                  styles.toggleChip,
                  {
                    borderColor: selected ? primaryColor : borderColor,
                    backgroundColor: selected ? `${primaryColor}1A` : "transparent",
                  },
                ]}
              >
                <ThemedText
                  style={[styles.toggleChipText, { color: selected ? primaryColor : mutedColor }]}
                >
                  {ev}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      </View>

      {error && (
        <ThemedText style={{ fontSize: 12, color: theme.colors.error }}>{error}</ThemedText>
      )}

      <ButtonRow align="end">
        <Button variant="secondary" tone="neutral" size="md" onPress={onDismiss}>
          {t("common.actions.cancel")}
        </Button>
        <Button
          variant="primary"
          size="md"
          loading={busy}
          onPress={() => void handleSave()}
          testID="plugin-config-save-btn"
        >
          {t("admin.settings.plugins.configModal.saveButton")}
        </Button>
      </ButtonRow>
    </ModalCard>
  );
}
