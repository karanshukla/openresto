import { useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Button from "@/components/common/Button";
import Input from "@/components/common/Input";
import { RowTextButton } from "@/components/common/RowTextButton";
import { DragHandle } from "./DragHandle";
import { theme } from "@/theme/theme";
import { updateSection, type SectionDto } from "@/api/restaurants";
import { styles as settingsStyles } from "./settings.styles";
import { styles } from "./SectionBlock.styles";

export function SectionHeader({
  section,
  restaurantId,
  totalSeats,
  groupCount,
  moveDisabled,
  dragging = false,
  deleteConfirmOpen,
  cardBg,
  borderColor,
  mutedColor,
  primaryColor,
  onDragStart,
  onMoveByKeyboard,
  onToggleKeyboardDrag,
  onCancelKeyboardDrag,
  onRenamed,
  onStartDelete,
}: {
  section: SectionDto;
  restaurantId: number;
  totalSeats: number;
  groupCount: number;
  moveDisabled?: boolean;
  dragging?: boolean;
  deleteConfirmOpen: boolean;
  cardBg: string;
  borderColor: string;
  mutedColor: string;
  primaryColor: string;
  onDragStart: (clientY: number) => void;
  onMoveByKeyboard: (delta: -1 | 1) => void;
  onToggleKeyboardDrag?: () => void;
  onCancelKeyboardDrag?: () => void;
  onRenamed: (name: string) => void;
  onStartDelete: () => void;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(section.name);
  const [saving, setSaving] = useState(false);

  return (
    <View style={[styles.header, { backgroundColor: cardBg, borderBottomColor: borderColor }]}>
      <View style={styles.headerCopy}>
        {editing ? (
          <Input
            value={draft}
            onChangeText={setDraft}
            placeholder={t("admin.settings.sectionBlock.namePlaceholder")}
            autoFocus
          />
        ) : (
          <>
            <ThemedText style={settingsStyles.editableValue}>{section.name}</ThemedText>
            <ThemedText style={[styles.headerSub, { color: mutedColor }]}>
              {groupCount > 0
                ? t("admin.settings.sectionBlock.headerSubtitleWithGroups", {
                    tables: t("admin.settings.locationCard.tablesCount", {
                      count: section.tables.length,
                    }),
                    seats: t("admin.settings.tableRow.seatsCount", { count: totalSeats }),
                    groups: t("admin.settings.sectionBlock.groupsCount", {
                      count: groupCount,
                    }),
                  })
                : t("admin.settings.sectionBlock.headerSubtitle", {
                    tables: t("admin.settings.locationCard.tablesCount", {
                      count: section.tables.length,
                    }),
                    seats: t("admin.settings.tableRow.seatsCount", { count: totalSeats }),
                  })}
            </ThemedText>
          </>
        )}
      </View>

      <View style={styles.headerActions}>
        {editing ? (
          <>
            <Button
              variant="secondary"
              tone="neutral"
              size="md"
              onPress={() => setEditing(false)}
              accessibilityLabel={t("admin.settings.sectionBlock.cancelRenameLabel", {
                name: section.name,
              })}
            >
              {t("common.actions.cancel")}
            </Button>
            <Button
              size="md"
              disabled={saving}
              loading={saving}
              accessibilityLabel={t("admin.settings.sectionBlock.saveNameLabel", {
                name: section.name,
              })}
              onPress={async () => {
                if (!draft.trim()) return;
                setSaving(true);
                const result = await updateSection(restaurantId, section.id, draft.trim());
                if (result) onRenamed(result.name);
                setSaving(false);
                setEditing(false);
              }}
            >
              {t("admin.settings.sectionBlock.save")}
            </Button>
          </>
        ) : (
          <>
            <DragHandle
              testID="section-drag-handle"
              disabled={moveDisabled}
              dragging={dragging}
              onDragStart={onDragStart}
              onMoveByKeyboard={onMoveByKeyboard}
              onToggleKeyboardDrag={onToggleKeyboardDrag}
              onCancelKeyboardDrag={onCancelKeyboardDrag}
              tooltip={t("admin.settings.sectionBlock.reorder")}
              accessibilityLabel={t("admin.settings.sectionBlock.reorderLabel", {
                name: section.name,
              })}
              accessibilityHint={t("admin.settings.sectionBlock.reorderHint")}
            />
            <RowTextButton
              testID="section-edit-btn"
              label={t("admin.settings.sectionBlock.edit")}
              icon="pencil-outline"
              color={primaryColor}
              onPress={() => {
                setDraft(section.name);
                setEditing(true);
              }}
              accessibilityLabel={t("admin.settings.sectionBlock.renameLabel", {
                name: section.name,
              })}
            />
            <RowTextButton
              testID="section-delete-btn"
              label={t("admin.settings.sectionBlock.delete")}
              icon="trash-outline"
              color={theme.colors.error}
              disabled={deleteConfirmOpen}
              onPress={onStartDelete}
              accessibilityLabel={t("admin.settings.sectionBlock.deleteSectionLabel", {
                name: section.name,
              })}
            />
          </>
        )}
      </View>
    </View>
  );
}
