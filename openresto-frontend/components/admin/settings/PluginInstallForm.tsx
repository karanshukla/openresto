import { useState } from "react";
import { Pressable, Switch, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Input from "@/components/common/Input";
import Button from "@/components/common/Button";
import { ButtonRow } from "@/components/common/ButtonRow";
import Select, { type SelectOption } from "@/components/common/Select";
import type { ApiKeyScope } from "@/api/apiKeys";
import {
  PLUGIN_EVENTS,
  PLUGIN_TRANSPORTS,
  adminInstallPlugin,
  type PluginCredentialsDto,
  type PluginTransport,
} from "@/api/plugins";
import { styles as settingsStyles } from "./settings.styles";
import { styles } from "./PluginsCard.styles";

export const ALL_PLUGIN_LOCATIONS = "__all__";

interface InstallDraft {
  name: string;
  description: string;
  transport: PluginTransport;
  restaurantId: string;
  webhookUrl: string;
  events: string[];
  includeGuestPii: boolean;
}

const emptyDraft = (): InstallDraft => ({
  name: "",
  description: "",
  transport: "pull",
  restaurantId: ALL_PLUGIN_LOCATIONS,
  webhookUrl: "",
  events: ["booking.created", "booking.updated", "booking.cancelled"],
  includeGuestPii: false,
});

export function PluginInstallForm({
  locationOptions,
  busy,
  onSetBusy,
  onError,
  onInstalled,
  onCancel,
  borderColor,
  mutedColor,
  primaryColor,
  surface2,
}: {
  locationOptions: SelectOption[];
  busy: boolean;
  onSetBusy: (busy: boolean) => void;
  onError: (message: string) => void;
  onInstalled: (credentials: PluginCredentialsDto) => void;
  onCancel: () => void;
  borderColor: string;
  mutedColor: string;
  primaryColor: string;
  surface2: string;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<InstallDraft>(emptyDraft());

  const toggleEvent = (eventType: string) => {
    setDraft((prev) => {
      const exists = prev.events.includes(eventType);
      return {
        ...prev,
        events: exists ? prev.events.filter((e) => e !== eventType) : [...prev.events, eventType],
      };
    });
  };

  const handleInstall = async () => {
    const name = draft.name.trim();
    if (!name) {
      onError(t("admin.settings.plugins.nameRequired"));
      return;
    }
    if (draft.events.length === 0) {
      onError(t("admin.settings.plugins.eventsRequired"));
      return;
    }
    if (draft.transport === "webhook" && !draft.webhookUrl.trim()) {
      onError(t("admin.settings.plugins.webhookUrlRequired"));
      return;
    }

    const scopes: ApiKeyScope[] = [{ resource: "bookings", access: "read" }];
    if (draft.includeGuestPii) {
      scopes.push({ resource: "guests", access: "read" });
    }

    onSetBusy(true);
    const res = await adminInstallPlugin({
      name,
      description: draft.description.trim() || undefined,
      transport: draft.transport,
      restaurantId: draft.restaurantId === ALL_PLUGIN_LOCATIONS ? null : Number(draft.restaurantId),
      events: draft.events,
      scopes,
      webhookUrl: draft.transport === "webhook" ? draft.webhookUrl.trim() : undefined,
    });
    onSetBusy(false);

    if (!res.ok) {
      onError(res.message);
      return;
    }

    setDraft(emptyDraft());
    onInstalled(res.data);
  };

  return (
    <View
      style={[
        settingsStyles.tile,
        { borderColor, backgroundColor: surface2, flexDirection: "column", gap: 12 },
      ]}
    >
      <View style={settingsStyles.field}>
        <ThemedText style={settingsStyles.fieldLabel}>
          {t("admin.settings.plugins.nameLabel")}
        </ThemedText>
        <Input
          value={draft.name}
          onChangeText={(name) => setDraft((d) => ({ ...d, name }))}
          placeholder={t("admin.settings.plugins.namePlaceholder")}
        />
      </View>

      <View style={settingsStyles.field}>
        <ThemedText style={settingsStyles.fieldLabel}>
          {t("admin.settings.plugins.descriptionLabel")}
        </ThemedText>
        <Input
          value={draft.description}
          onChangeText={(description) => setDraft((d) => ({ ...d, description }))}
          placeholder={t("admin.settings.plugins.descriptionPlaceholder")}
        />
      </View>

      <View>
        <ThemedText style={settingsStyles.fieldLabel}>
          {t("admin.settings.plugins.transportLabel")}
        </ThemedText>
        <View style={styles.chipRow}>
          {PLUGIN_TRANSPORTS.map((mode) => {
            const selected = draft.transport === mode;
            return (
              <Pressable
                key={mode}
                onPress={() => setDraft((d) => ({ ...d, transport: mode }))}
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
                  {mode === "pull"
                    ? t("admin.settings.plugins.transportPull")
                    : t("admin.settings.plugins.transportWebhook")}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      </View>

      {draft.transport === "webhook" && (
        <View style={settingsStyles.field}>
          <ThemedText style={settingsStyles.fieldLabel}>
            {t("admin.settings.plugins.webhookUrlLabel")}
          </ThemedText>
          <Input
            value={draft.webhookUrl}
            onChangeText={(webhookUrl) => setDraft((d) => ({ ...d, webhookUrl }))}
            placeholder="https://example.com/webhooks/openresto"
          />
        </View>
      )}

      <View style={settingsStyles.field}>
        <ThemedText style={settingsStyles.fieldLabel}>
          {t("admin.settings.plugins.locationLabel")}
        </ThemedText>
        <Select
          options={locationOptions}
          selectedValue={draft.restaurantId}
          onSelect={(v) => setDraft((d) => ({ ...d, restaurantId: String(v) }))}
        />
      </View>

      <View>
        <ThemedText style={settingsStyles.fieldLabel}>
          {t("admin.settings.plugins.eventsLabel")}
        </ThemedText>
        <View style={styles.chipRow}>
          {PLUGIN_EVENTS.map((ev) => {
            const selected = draft.events.includes(ev);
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

      <View style={styles.filterRow}>
        <View style={{ flex: 1 }}>
          <ThemedText style={settingsStyles.fieldLabel}>
            {t("admin.settings.plugins.includeGuestPiiLabel")}
          </ThemedText>
          <ThemedText style={[styles.metaText, { color: mutedColor }]}>
            {t("admin.settings.plugins.includeGuestPiiHint")}
          </ThemedText>
        </View>
        <Switch
          value={draft.includeGuestPii}
          onValueChange={(includeGuestPii) => setDraft((d) => ({ ...d, includeGuestPii }))}
        />
      </View>

      <ButtonRow align="start">
        <Button
          variant="secondary"
          tone="neutral"
          size="md"
          onPress={() => {
            setDraft(emptyDraft());
            onCancel();
          }}
        >
          {t("common.actions.cancel")}
        </Button>
        <Button variant="primary" size="md" loading={busy} onPress={() => void handleInstall()}>
          {t("admin.settings.plugins.installSubmit")}
        </Button>
      </ButtonRow>
    </View>
  );
}
