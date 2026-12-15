import { useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Button from "@/components/common/Button";
import Input from "@/components/common/Input";
import { RowTextButton } from "@/components/common/RowTextButton";
import { RowIconButton } from "./RowIconButton";
import { theme } from "@/theme/theme";
import { updateSection, type SectionDto } from "@/api/restaurants";
import { styles as settingsStyles } from "./settings.styles";
import { styles } from "./SectionBlock.styles";

export function SectionHeader({
  section,
  restaurantId,
  totalSeats,
  groupCount,
  isFirst,
  isLast,
  moveDisabled,
  deleteConfirmOpen,
  cardBg,
  borderColor,
  mutedColor,
  primaryColor,
  onMoveUp,
  onMoveDown,
  onRenamed,
  onStartDelete,
}: {
  section: SectionDto;
  restaurantId: number;
  totalSeats: number;
  groupCount: number;
  isFirst: boolean;
  isLast: boolean;
  moveDisabled?: boolean;
  deleteConfirmOpen: boolean;
  cardBg: string;
  borderColor: string;
  mutedColor: string;
  primaryColor: string;
  onMoveUp: () => void;
  onMoveDown: () => void;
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
            <RowIconButton
              testID="section-move-up-btn"
              name="arrow-up-outline"
              color={isFirst ? mutedColor : primaryColor}
              disabled={isFirst || moveDisabled}
              onPress={() => {
                if (!isFirst) onMoveUp();
              }}
              accessibilityLabel={t("admin.settings.sectionBlock.moveUpLabel", {
                name: section.name,
              })}
              accessibilityHint={t("admin.settings.sectionBlock.moveUpHint")}
            />
            <RowIconButton
              testID="section-move-down-btn"
              name="arrow-down-outline"
              color={isLast ? mutedColor : primaryColor}
              disabled={isLast || moveDisabled}
              onPress={() => {
                if (!isLast) onMoveDown();
              }}
              accessibilityLabel={t("admin.settings.sectionBlock.moveDownLabel", {
                name: section.name,
              })}
              accessibilityHint={t("admin.settings.sectionBlock.moveDownHint")}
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
