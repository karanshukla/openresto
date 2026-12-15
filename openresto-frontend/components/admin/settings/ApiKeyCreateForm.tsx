import { useState } from "react";
import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Input from "@/components/common/Input";
import Button from "@/components/common/Button";
import { ButtonRow } from "@/components/common/ButtonRow";
import {
  adminCreateApiKey,
  READ_ONLY_SCOPE_RESOURCES,
  SCOPE_RESOURCES,
  type CreatedApiKey,
  type ScopeResource,
} from "@/api/apiKeys";
import {
  EXPIRY_PRESETS,
  READ_ONLY_SCOPE_LEVELS,
  SCOPE_LEVELS,
  emptyScopeState,
  expiryIsoFor,
  expiryPresetLabel,
  resourceDescription,
  resourceLabel,
  scopeLevelLabel,
  scopesFromState,
  type ExpiryPreset,
  type ScopeLevel,
  type ScopeState,
} from "./apiKeyLabels";
import { styles as settingsStyles } from "./settings.styles";
import { styles } from "./ApiKeysCard.styles";

interface NewKeyState {
  name: string;
  scopes: ScopeState;
  expiryPreset: ExpiryPreset;
}

const emptyNewKey = (): NewKeyState => ({
  name: "",
  scopes: emptyScopeState(),
  expiryPreset: "1y",
});

export function ApiKeyCreateForm({
  busy,
  onSetBusy,
  onError,
  onCreated,
  onCancel,
  borderColor,
  mutedColor,
  primaryColor,
}: {
  busy: boolean;
  onSetBusy: (busy: boolean) => void;
  onError: (message: string) => void;
  onCreated: (key: CreatedApiKey) => void;
  onCancel: () => void;
  borderColor: string;
  mutedColor: string;
  primaryColor: string;
}) {
  const { t } = useTranslation();
  const [newKey, setNewKey] = useState<NewKeyState>(emptyNewKey());

  const setScopeLevel = (resource: ScopeResource, level: ScopeLevel) => {
    setNewKey((s) => ({ ...s, scopes: { ...s.scopes, [resource]: level } }));
  };

  const handleCreate = async () => {
    const name = newKey.name.trim();
    if (!name) {
      onError(t("admin.settings.apiKeys.nameRequired"));
      return;
    }
    const scopes = scopesFromState(newKey.scopes);
    if (scopes.length === 0) {
      onError(t("admin.settings.apiKeys.scopeRequired"));
      return;
    }

    onSetBusy(true);
    const result = await adminCreateApiKey(
      newKey.expiryPreset === "none"
        ? { name, scopes, neverExpires: true }
        : { name, scopes, expiresAt: expiryIsoFor(newKey.expiryPreset) }
    );
    onSetBusy(false);

    if (!result.ok) {
      onError(result.message);
      return;
    }
    setNewKey(emptyNewKey());
    onCreated(result.key);
  };

  return (
    <View style={settingsStyles.addForm}>
      <View style={settingsStyles.field}>
        <ThemedText style={settingsStyles.fieldLabel}>
          {t("admin.settings.apiKeys.nameLabel")}
        </ThemedText>
        <Input
          value={newKey.name}
          onChangeText={(name) => setNewKey((s) => ({ ...s, name }))}
          placeholder={t("admin.settings.apiKeys.namePlaceholder")}
        />
      </View>

      <View style={styles.scopeField}>
        <ThemedText style={settingsStyles.fieldLabel}>
          {t("admin.settings.apiKeys.scopesLabel")}
        </ThemedText>
        <View style={styles.scopeGrid}>
          {SCOPE_RESOURCES.map((resource) => {
            const levels = READ_ONLY_SCOPE_RESOURCES.has(resource)
              ? READ_ONLY_SCOPE_LEVELS
              : SCOPE_LEVELS;
            return (
              <View key={resource} style={[styles.scopeRow, { borderTopColor: borderColor }]}>
                <View style={styles.scopeRowText}>
                  <ThemedText style={styles.scopeResourceLabel}>
                    {resourceLabel(t, resource)}
                  </ThemedText>
                  <ThemedText style={[styles.scopeResourceHint, { color: mutedColor }]}>
                    {resourceDescription(t, resource)}
                  </ThemedText>
                </View>
                <View
                  accessibilityRole="radiogroup"
                  accessibilityLabel={resourceLabel(t, resource)}
                  style={styles.scopeToggles}
                >
                  {levels.map((level) => {
                    const selected = newKey.scopes[resource] === level;
                    return (
                      <Pressable
                        key={level}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: selected }}
                        accessibilityLabel={
                          level === "none"
                            ? t("admin.settings.apiKeys.scopeNoneToggleLabel", {
                                resource: resourceLabel(t, resource),
                              })
                            : t("admin.settings.apiKeys.scopeToggleLabel", {
                                resource: resourceLabel(t, resource),
                                access: scopeLevelLabel(t, level),
                              })
                        }
                        onPress={() => setScopeLevel(resource, level)}
                        style={[
                          styles.scopeChip,
                          { borderColor: selected ? primaryColor : borderColor },
                          selected && { backgroundColor: `${primaryColor}14` },
                        ]}
                      >
                        <ThemedText
                          style={[
                            styles.scopeChipText,
                            { color: selected ? primaryColor : mutedColor },
                          ]}
                        >
                          {scopeLevelLabel(t, level)}
                        </ThemedText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </View>
      </View>

      <View style={settingsStyles.field}>
        <ThemedText style={settingsStyles.fieldLabel}>
          {t("admin.settings.apiKeys.expiryLabel")}
        </ThemedText>
        <View style={styles.expiryChoices}>
          {EXPIRY_PRESETS.map((preset) => {
            const selected = newKey.expiryPreset === preset;
            return (
              <Pressable
                key={preset}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={expiryPresetLabel(t, preset)}
                onPress={() => setNewKey((s) => ({ ...s, expiryPreset: preset }))}
                style={[
                  styles.scopeChip,
                  { borderColor: selected ? primaryColor : borderColor },
                  selected && { backgroundColor: `${primaryColor}14` },
                ]}
              >
                <ThemedText
                  style={[styles.scopeChipText, { color: selected ? primaryColor : mutedColor }]}
                >
                  {expiryPresetLabel(t, preset)}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
        <ThemedText style={[settingsStyles.fieldHint, { color: mutedColor }]}>
          {t("admin.settings.apiKeys.expiryHint")}
        </ThemedText>
      </View>

      <ButtonRow style={settingsStyles.formActions}>
        <Button
          variant="secondary"
          tone="neutral"
          size="md"
          onPress={() => {
            setNewKey(emptyNewKey());
            onCancel();
          }}
        >
          {t("common.actions.cancel")}
        </Button>
        <Button
          size="md"
          icon="add"
          onPress={handleCreate}
          loading={busy}
          accessibilityLabel={t("admin.settings.apiKeys.addThisKeyLabel")}
        >
          {busy ? t("common.status.adding") : t("admin.settings.apiKeys.add")}
        </Button>
      </ButtonRow>
    </View>
  );
}
