import { Switch, View } from "react-native";
import { ThemedText } from "@/components/themed-text";
import Input from "@/components/common/Input";
import Select from "@/components/common/Select";
import type { PluginConfigFieldDto } from "@/api/plugins";
import { styles as settingsStyles } from "./settings.styles";
import { styles } from "./PluginsCard.styles";

export function buildDefaultConfig(
  schema: PluginConfigFieldDto[],
  existing?: Record<string, unknown> | null
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of schema) {
    if (existing && existing[field.key] !== undefined && existing[field.key] !== null) {
      out[field.key] = existing[field.key];
    } else if (field.defaultValue !== undefined && field.defaultValue !== null) {
      out[field.key] = field.defaultValue;
    } else if (field.type === "boolean") {
      out[field.key] = false;
    } else if (field.type === "select" && field.options && field.options.length > 0) {
      out[field.key] = field.options[0];
    } else {
      out[field.key] = "";
    }
  }
  return out;
}

export function serializeConfigDraft(
  schema: PluginConfigFieldDto[],
  values: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of schema) {
    const raw = values[field.key];
    if (field.type === "boolean") {
      out[field.key] = Boolean(raw);
    } else if (field.type === "number") {
      if (raw !== "" && raw !== undefined && raw !== null) {
        const parsed = Number(raw);
        if (!Number.isNaN(parsed)) out[field.key] = parsed;
      }
    } else if (typeof raw === "string") {
      const trimmed = raw.trim();
      if (trimmed.length > 0 || field.required) {
        out[field.key] = trimmed;
      }
    } else if (raw !== undefined && raw !== null) {
      out[field.key] = raw;
    }
  }
  return out;
}

export function PluginConfigFields({
  schema,
  values,
  onChange,
  mutedColor,
}: {
  schema: PluginConfigFieldDto[];
  values: Record<string, unknown>;
  onChange: (key: string, value: unknown) => void;
  mutedColor: string;
}) {
  if (schema.length === 0) return null;

  return (
    <View style={{ gap: 10 }}>
      {schema.map((field) => {
        const label = field.required ? `${field.label} *` : field.label;

        if (field.type === "boolean") {
          return (
            <View key={field.key} style={styles.filterRow}>
              <View style={{ flex: 1 }}>
                <ThemedText style={settingsStyles.fieldLabel}>{label}</ThemedText>
                {field.helpText && (
                  <ThemedText style={[styles.metaText, { color: mutedColor }]}>
                    {field.helpText}
                  </ThemedText>
                )}
              </View>
              <Switch
                value={Boolean(values[field.key])}
                onValueChange={(next) => onChange(field.key, next)}
                accessibilityLabel={field.label}
              />
            </View>
          );
        }

        if (field.type === "select" && field.options && field.options.length > 0) {
          const selected =
            typeof values[field.key] === "string"
              ? (values[field.key] as string)
              : field.options[0];
          return (
            <View key={field.key} style={settingsStyles.field}>
              <ThemedText style={settingsStyles.fieldLabel}>{label}</ThemedText>
              <Select
                options={field.options.map((opt) => ({ label: opt, value: opt }))}
                selectedValue={selected}
                onSelect={(v) => onChange(field.key, String(v))}
              />
              {field.helpText && (
                <ThemedText style={[styles.metaText, { color: mutedColor }]}>
                  {field.helpText}
                </ThemedText>
              )}
            </View>
          );
        }

        return (
          <View key={field.key} style={settingsStyles.field}>
            <ThemedText style={settingsStyles.fieldLabel}>{label}</ThemedText>
            <Input
              value={values[field.key] != null ? String(values[field.key]) : ""}
              onChangeText={(text) => onChange(field.key, text)}
              placeholder={field.placeholder ?? undefined}
              keyboardType={field.type === "number" ? "numeric" : "default"}
              testID={`plugin-config-field-${field.key}`}
            />
            {field.helpText && (
              <ThemedText style={[styles.metaText, { color: mutedColor }]}>
                {field.helpText}
              </ThemedText>
            )}
          </View>
        );
      })}
    </View>
  );
}
