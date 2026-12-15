import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Input from "@/components/common/Input";
import Button from "@/components/common/Button";
import { ButtonRow } from "@/components/common/ButtonRow";
import { Icon, type IconName } from "@/components/common/Icon";
import type { ThemeColors } from "@/theme/theme";
import { styles as settingsStyles } from "./settings.styles";
import { styles } from "./HighlightsCard.styles";

export const HIGHLIGHT_ICON_OPTIONS = [
  "flame-outline",
  "star-outline",
  "heart-outline",
  "sparkles-outline",
  "ribbon-outline",
  "trophy-outline",
  "thumbs-up-outline",
  "restaurant-outline",
  "wine-outline",
  "cafe-outline",
  "beer-outline",
  "pizza-outline",
  "ice-cream-outline",
  "leaf-outline",
  "nutrition-outline",
  "fish-outline",
  "egg-outline",
  "musical-notes-outline",
  "people-outline",
  "person-outline",
  "accessibility-outline",
  "car-outline",
  "wifi-outline",
  "card-outline",
  "gift-outline",
  "calendar-outline",
  "time-outline",
  "pricetag-outline",
  "camera-outline",
  "sunny-outline",
] as const;

export type HighlightIconKey = (typeof HIGHLIGHT_ICON_OPTIONS)[number];

export interface HighlightEditState {
  title: string;
  body: string;
  iconKey: HighlightIconKey;
  sortOrder: number;
  link: string;
}

export function emptyHighlightEdit(sortOrder = 0): HighlightEditState {
  return { title: "", body: "", iconKey: "star-outline", sortOrder, link: "" };
}

export function HighlightEditForm({
  state,
  onChange,
  onSave,
  onCancel,
  saving,
  primaryColor,
  surface2,
  borderColor,
  mutedColor,
  colors,
  error,
  isNew = false,
}: {
  state: HighlightEditState;
  onChange: (s: HighlightEditState) => void;
  onSave: () => void;
  onCancel: () => void;
  saving: boolean;
  primaryColor: string;
  surface2: string;
  borderColor: string;
  mutedColor: string;
  colors: ThemeColors;
  /** Inline validation/server error shown above the action row. Null/undefined hides it. */
  error?: string | null;
  /** Labels the commit as a create rather than a save — the same form serves both. */
  isNew?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <View style={[settingsStyles.editForm, { backgroundColor: surface2, borderColor }]}>
      <View style={settingsStyles.editFormIconField}>
        <ThemedText style={[settingsStyles.fieldLabel, { color: mutedColor }]}>
          {t("admin.settings.highlights.iconLabel")}
        </ThemedText>
        <View style={settingsStyles.editFormIconGrid}>
          {HIGHLIGHT_ICON_OPTIONS.map((icon) => (
            <Pressable
              key={icon}
              onPress={() => onChange({ ...state, iconKey: icon })}
              accessibilityRole="radio"
              accessibilityLabel={t("admin.settings.highlights.iconOptionLabel", { icon })}
              accessibilityState={{ checked: state.iconKey === icon }}
              style={[
                settingsStyles.editFormSwatch,
                {
                  borderColor: state.iconKey === icon ? primaryColor : borderColor,
                  backgroundColor: state.iconKey === icon ? primaryColor + "22" : colors.input,
                },
              ]}
            >
              <Icon
                name={icon as IconName}
                size="lg"
                color={state.iconKey === icon ? primaryColor : mutedColor}
              />
            </Pressable>
          ))}
        </View>
      </View>

      <View style={settingsStyles.editFormField}>
        <ThemedText style={[settingsStyles.fieldLabel, { color: mutedColor }]}>
          {t("admin.settings.highlights.titleLabel")}
        </ThemedText>
        <Input
          value={state.title}
          onChangeText={(v) => onChange({ ...state, title: v })}
          placeholder={t("admin.settings.highlights.titlePlaceholder")}
        />
      </View>

      <View style={settingsStyles.editFormField}>
        <ThemedText style={[settingsStyles.fieldLabel, { color: mutedColor }]}>
          {t("admin.settings.highlights.descriptionLabel")}
        </ThemedText>
        <Input
          value={state.body}
          onChangeText={(v) => onChange({ ...state, body: v })}
          placeholder={t("admin.settings.highlights.descriptionPlaceholder")}
          multiline
          numberOfLines={3}
          style={styles.bodyInput}
        />
      </View>

      <View style={settingsStyles.editFormField}>
        <ThemedText style={[settingsStyles.fieldLabel, { color: mutedColor }]}>
          {t("admin.settings.highlights.linkLabel")}
        </ThemedText>
        <Input
          value={state.link}
          onChangeText={(v) => onChange({ ...state, link: v })}
          placeholder={t("admin.settings.highlights.linkPlaceholder")}
          autoCapitalize="none"
          keyboardType="url"
        />
        <ThemedText style={[styles.linkHint, { color: mutedColor }]}>
          {t("admin.settings.highlights.linkHint")}
        </ThemedText>
      </View>

      {error ? (
        <ThemedText style={[settingsStyles.errorText, settingsStyles.editFormError]}>
          {error}
        </ThemedText>
      ) : null}

      <ButtonRow>
        <Button
          variant="secondary"
          tone="neutral"
          size="md"
          onPress={onCancel}
          accessibilityLabel={t("admin.settings.highlights.cancelLabel")}
        >
          {t("common.actions.cancel")}
        </Button>
        <Button
          size="md"
          icon={isNew ? "add" : "checkmark"}
          onPress={onSave}
          disabled={saving || !state.title.trim()}
          loading={saving}
          accessibilityLabel={
            isNew
              ? t("admin.settings.highlights.addThisLabel")
              : t("admin.settings.highlights.saveThisLabel")
          }
        >
          {isNew
            ? saving
              ? t("common.status.adding")
              : t("admin.settings.highlights.add")
            : saving
              ? t("common.status.saving")
              : t("admin.settings.highlights.save")}
        </Button>
      </ButtonRow>
    </View>
  );
}
