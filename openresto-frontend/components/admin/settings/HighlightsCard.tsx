import { useState, useEffect } from "react";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { View, ActivityIndicator } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Input from "@/components/common/Input";
import { useAppTheme } from "@/hooks/use-app-theme";
import { theme } from "@/theme/theme";
import {
  adminGetHighlights,
  adminCreateHighlight,
  adminUpdateHighlight,
  adminDeleteHighlight,
  AdminHighlightDto,
} from "@/api/admin";
import { useBrand } from "@/context/BrandContext";
import { useAutosave } from "@/hooks/use-autosave";
import { AnimatedAccordion } from "@/components/common/AnimatedAccordion";
import { isValidUrl } from "@/utils/validation";
import { styles as settingsStyles } from "./settings.styles";
import { AccordionCardHeader } from "./AccordionCardHeader";
import { styles } from "./HighlightsCard.styles";
import { useBrandDraftPublish } from "./BrandDraftContext";
import { saveBrandFields } from "./brandAutosave";
import { SaveStatus } from "./SaveStatus";
import {
  HighlightEditForm,
  emptyHighlightEdit,
  type HighlightEditState,
  type HighlightIconKey,
} from "./HighlightEditForm";
import Button from "@/components/common/Button";
import { ButtonRow } from "@/components/common/ButtonRow";
import { RowTextButton } from "@/components/common/RowTextButton";
import { Icon, type IconName } from "@/components/common/Icon";

export function HighlightsCard({
  borderColor,
  mutedColor,
  cardBg,
}: {
  borderColor: string;
  mutedColor: string;
  cardBg: string;
}) {
  const { t } = useTranslation();
  const { colors, isDark, primaryColor } = useAppTheme();
  const brand = useBrand();
  const surface2 = isDark ? "#252729" : "#f9fafb";

  const [highlights, setHighlights] = useState<AdminHighlightDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<number | "new" | null>(null);
  const [editState, setEditState] = useState<HighlightEditState>(emptyHighlightEdit());
  const [saving, setSaving] = useState(false);
  const [highlightMsg, setHighlightMsg] = useState<string | null>(null);
  const [expanded, setExpanded] = usePersistedState("settings:highlights:expanded", true);

  const [heading, setHeading] = useState(brand.highlightsHeading ?? "");
  const [subheading, setSubheading] = useState(brand.highlightsSubheading ?? "");

  useBrandDraftPublish({
    highlightsHeading: heading,
    highlightsSubheading: subheading,
    highlights: highlights.map((h) => ({
      id: h.id,
      title: h.title,
      body: h.body,
      iconKey: h.iconKey,
      link: h.link,
    })),
  });

  const copyAutosave = useAutosave({
    values: {
      highlightsHeading: heading.trim(),
      highlightsSubheading: subheading.trim(),
    },
    saved: {
      highlightsHeading: brand.highlightsHeading ?? "",
      highlightsSubheading: brand.highlightsSubheading ?? "",
    },
    save: saveBrandFields,
    onRestore: (previous) => {
      setHeading(previous.highlightsHeading);
      setSubheading(previous.highlightsSubheading);
    },
  });

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHeading(brand.highlightsHeading ?? "");
    setSubheading(brand.highlightsSubheading ?? "");
  }, [brand]);

  useEffect(() => {
    adminGetHighlights().then((data) => {
      setHighlights(data);
      setLoading(false);
    });
  }, []);

  const startEdit = (h: AdminHighlightDto) => {
    setEditingId(h.id);
    setHighlightMsg(null);
    setEditState({
      title: h.title,
      body: h.body,
      iconKey: h.iconKey as HighlightIconKey,
      sortOrder: h.sortOrder,
      link: h.link ?? "",
    });
  };

  const startNew = () => {
    setEditingId("new");
    setHighlightMsg(null);
    setEditState(emptyHighlightEdit(highlights.length));
  };

  const cancelEdit = () => {
    setEditingId(null);
    setHighlightMsg(null);
    setEditState(emptyHighlightEdit());
  };

  const clearStaleError = (s: HighlightEditState) => {
    setHighlightMsg(null);
    setEditState(s);
  };

  const save = async () => {
    if (!editState.title.trim() || editingId == null) return;
    // Client-side URL pre-flight on the optional link (mirrors backend UrlValidator). The link
    // is optional, so only validate when the admin actually entered something.
    const trimmedLink = editState.link.trim();
    if (trimmedLink && !isValidUrl(trimmedLink)) {
      setHighlightMsg(t("admin.settings.highlights.invalidLinkUrl"));
      return;
    }
    const payload = {
      title: editState.title.trim(),
      body: editState.body.trim(),
      iconKey: editState.iconKey,
      sortOrder: editState.sortOrder,
      link: trimmedLink || null,
    };

    setHighlightMsg(null);
    setSaving(true);
    const result =
      editingId === "new"
        ? await adminCreateHighlight(payload)
        : await adminUpdateHighlight(editingId, payload);
    setSaving(false);

    if (!result) {
      setHighlightMsg(t("admin.settings.highlights.serverUnreachable"));
      return;
    }
    if (!result.ok) {
      setHighlightMsg(result.message);
      return;
    }
    setHighlights((prev) =>
      editingId === "new"
        ? [...prev, result.data]
        : prev.map((h) => (h.id === editingId ? result.data : h))
    );
    cancelEdit();
  };

  const remove = async (id: number) => {
    const ok = await adminDeleteHighlight(id);
    if (ok) setHighlights((prev) => prev.filter((h) => h.id !== id));
  };

  return (
    <View style={[settingsStyles.secCard, { backgroundColor: cardBg, borderColor }]}>
      <AccordionCardHeader
        icon="sparkles-outline"
        title={t("admin.settings.highlights.title")}
        subtitle={
          loading
            ? t("common.status.loading")
            : highlights.length > 0
              ? t("admin.settings.highlights.countSubtitle", { count: highlights.length })
              : t("admin.settings.highlights.noneSubtitle")
        }
        expanded={expanded}
        onToggle={() => setExpanded((v) => !v)}
        primaryColor={primaryColor}
        mutedColor={mutedColor}
      />

      <AnimatedAccordion expanded={expanded}>
        <View style={[settingsStyles.secForm, { borderTopColor: borderColor, gap: 12 }]}>
          <View style={settingsStyles.fieldRow}>
            <View style={[settingsStyles.field, settingsStyles.fieldFlex]}>
              <ThemedText style={settingsStyles.fieldLabel}>
                {t("admin.settings.highlights.headingLabel")}
              </ThemedText>
              <Input
                value={heading}
                onChangeText={setHeading}
                placeholder={t("admin.settings.highlights.headingPlaceholder")}
                maxLength={60}
              />
              <ThemedText style={[settingsStyles.fieldHint, { color: mutedColor }]}>
                {t("admin.settings.highlights.headingHint")}
              </ThemedText>
            </View>

            <View style={[settingsStyles.field, settingsStyles.fieldFlex]}>
              <ThemedText style={settingsStyles.fieldLabel}>
                {t("admin.settings.highlights.subheadingLabel")}
              </ThemedText>
              <Input
                value={subheading}
                onChangeText={setSubheading}
                placeholder={t("admin.settings.highlights.subheadingPlaceholder")}
                maxLength={60}
              />
            </View>
          </View>

          <SaveStatus
            status={copyAutosave.status}
            error={copyAutosave.error}
            onRetry={copyAutosave.retry}
            onUndo={copyAutosave.undo}
            mutedColor={mutedColor}
            testID="highlights-copy-save-status"
          />

          <View style={[styles.divider, { backgroundColor: borderColor }]} />

          {loading ? (
            <ActivityIndicator color={primaryColor} />
          ) : (
            <View style={styles.list}>
              {highlights.length === 0 && editingId !== "new" && (
                <View style={[settingsStyles.emptyState, { borderColor }]}>
                  <Icon name="sparkles-outline" size={22} color={mutedColor} />
                  <ThemedText style={[settingsStyles.emptyStateText, { color: mutedColor }]}>
                    {t("admin.settings.highlights.emptyState")}
                  </ThemedText>
                </View>
              )}
              {highlights.map((h) => (
                <View key={h.id}>
                  {editingId === h.id ? (
                    <HighlightEditForm
                      state={editState}
                      onChange={clearStaleError}
                      onSave={save}
                      onCancel={cancelEdit}
                      saving={saving}
                      primaryColor={primaryColor}
                      surface2={surface2}
                      borderColor={borderColor}
                      mutedColor={mutedColor}
                      colors={colors}
                      error={highlightMsg}
                    />
                  ) : (
                    <View
                      style={[
                        settingsStyles.tile,
                        styles.tileTop,
                        { backgroundColor: surface2, borderColor },
                      ]}
                    >
                      <View
                        style={[settingsStyles.tileIcon, { backgroundColor: cardBg, borderColor }]}
                      >
                        <Icon name={h.iconKey as IconName} size="lg" color={primaryColor} />
                      </View>
                      <View style={settingsStyles.tileCopy}>
                        <ThemedText style={settingsStyles.tileTitle}>{h.title}</ThemedText>
                        <ThemedText style={[styles.body, { color: mutedColor }]}>
                          {h.body}
                        </ThemedText>
                        {h.link ? (
                          <View style={styles.linkRow}>
                            <Icon name="link-outline" size={11} color={primaryColor} />
                            <ThemedText
                              style={[styles.linkText, { color: primaryColor }]}
                              numberOfLines={1}
                            >
                              {h.link}
                            </ThemedText>
                          </View>
                        ) : null}
                      </View>
                      <View style={styles.actions}>
                        <RowTextButton
                          label={t("admin.settings.highlights.edit")}
                          icon="pencil-outline"
                          color={mutedColor}
                          onPress={() => startEdit(h)}
                          accessibilityLabel={t("admin.settings.highlights.editLabel", {
                            title: h.title,
                          })}
                        />
                        <RowTextButton
                          label={t("admin.settings.highlights.delete")}
                          icon="trash-outline"
                          color={theme.colors.error}
                          onPress={() => remove(h.id)}
                          accessibilityLabel={t("admin.settings.highlights.deleteLabel", {
                            title: h.title,
                          })}
                        />
                      </View>
                    </View>
                  )}
                </View>
              ))}

              {editingId === "new" && (
                <HighlightEditForm
                  state={editState}
                  onChange={clearStaleError}
                  onSave={save}
                  onCancel={cancelEdit}
                  saving={saving}
                  primaryColor={primaryColor}
                  surface2={surface2}
                  borderColor={borderColor}
                  mutedColor={mutedColor}
                  colors={colors}
                  error={highlightMsg}
                  isNew
                />
              )}

              {editingId !== "new" && (
                <ButtonRow align="start">
                  <Button
                    size="md"
                    icon="add"
                    onPress={startNew}
                    accessibilityLabel={t("admin.settings.highlights.addLabel")}
                  >
                    {t("admin.settings.highlights.add")}
                  </Button>
                </ButtonRow>
              )}
            </View>
          )}
        </View>
      </AnimatedAccordion>
    </View>
  );
}
