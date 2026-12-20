import { useState } from "react";
import { View, Pressable } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Input from "@/components/common/Input";
import Select from "@/components/common/Select";
import { theme } from "@/theme/theme";
import { TableDto, deleteTable, updateTable, fetchTableDeleteImpact } from "@/api/restaurants";
import { useAppTheme } from "@/hooks/use-app-theme";
import { hexToRgba } from "@/utils/colors";
import { buildSeatOptions } from "@/utils/seatOptions";
import { styles as settingsStyles } from "./settings.styles";
import { styles } from "./TableRow.styles";
import Button from "@/components/common/Button";
import { ButtonRow } from "@/components/common/ButtonRow";
import { RowTextButton } from "@/components/common/RowTextButton";
import { DragHandle } from "./DragHandle";
import { Icon } from "@/components/common/Icon";

/**
 * Group membership context for a table row (#273). When present, the row renders inside a
 * combinable group: a ⛓ chip with the group label and a remove (unlink) affordance.
 */
export interface TableRowGroupContext {
  id: number;
  /** Pre-formatted chip label, e.g. "Tables 8 + 9 (8 combined)" or "Window booths (8 seats)". */
  label: string;
  combinedSeats: number;
}

/**
 * One table in the admin's section list, in four mutually exclusive modes: selection (picking
 * tables to combine), delete confirmation, edit, and the default row.
 *
 * Destroying a table is two taps, and the confirmation replaces the row in place rather than
 * opening a centre-screen modal, so the consequence it names — the count of future bookings that
 * would lose their table reference — is read next to the table it applies to.
 */
export function TableRow({
  table,
  restaurantId,
  sectionId,
  isDark,
  borderColor,
  onUpdated,
  onDeleted,
  group,
  onLink,
  onUnlink,
  selectionMode = false,
  selected = false,
  onToggleSelect,
  disabledInSelection = false,
  moveDisabled = false,
  dragging = false,
  onDragStart,
  onMoveByKeyboard,
  onToggleKeyboardDrag,
  onCancelKeyboardDrag,
}: {
  table: TableDto;
  restaurantId: number;
  sectionId: number;
  isDark: boolean;
  borderColor: string;
  onUpdated: (t: TableDto) => void;
  onDeleted: () => void;
  /** Group membership context; undefined when the table is standalone. */
  group?: TableRowGroupContext;
  /** Enter selection mode to start a new group from this table. Standalone rows only. */
  onLink?: () => void;
  /** Remove this table from its group. Grouped rows only. */
  onUnlink?: () => void;
  /** True while SectionBlock is in combine-selection mode. */
  selectionMode?: boolean;
  /** Whether this row is currently selected in selection mode. */
  selected?: boolean;
  /** Toggle selection in selection mode. */
  onToggleSelect?: () => void;
  /** Disabled (already grouped) in selection mode. */
  disabledInSelection?: boolean;
  moveDisabled?: boolean;
  dragging?: boolean;
  onDragStart?: (clientY: number) => void;
  onMoveByKeyboard?: (delta: -1 | 1) => void;
  onToggleKeyboardDrag?: () => void;
  onCancelKeyboardDrag?: () => void;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(table.name ?? "");
  const [draftSeats, setDraftSeats] = useState(table.seats);
  const [draftWalkInOnly, setDraftWalkInOnly] = useState(!!table.walkInOnly);
  const [saving, setSaving] = useState(false);
  const [deleteStep, setDeleteStep] = useState<"idle" | "confirm">("idle");
  /** Null while loading, and when the read fails — the confirmation falls back to generic copy. */
  const [impact, setImpact] = useState<number | null>(null);
  const [impactLoading, setImpactLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { primaryColor, colors } = useAppTheme();
  const mutedColor = colors.muted;

  const tableName = table.name ?? t("admin.settings.tableRow.tableFallbackName", { id: table.id });
  // Shared with SocialLinkRow / HighlightsCard so the table tiles are indistinguishable from the
  // rest of the settings cards.
  const surface2 = isDark ? "#252729" : "#f9fafb";
  const cardBg = colors.card;
  const surfaceMuted = isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)";

  const startDelete = async () => {
    setDeleteStep("confirm");
    setImpact(null);
    setImpactLoading(true);
    const result = await fetchTableDeleteImpact(restaurantId, sectionId, table.id);
    // Best-effort: a failed read must not block the destructive action behind a count.
    setImpact(result?.bookings ?? null);
    setImpactLoading(false);
  };

  const cancelDelete = () => {
    setDeleteStep("idle");
    setImpact(null);
    setImpactLoading(false);
  };

  const confirmDelete = async () => {
    setDeleting(true);
    const success = await deleteTable(restaurantId, sectionId, table.id);
    setDeleting(false);
    if (success) onDeleted();
  };

  // A table already in a group keeps its chip but is locked: a table belongs to one group.
  if (selectionMode) {
    const isGrouped = !!group || disabledInSelection;
    return (
      <Pressable
        testID={`table-select-row-${table.id}`}
        onPress={isGrouped ? undefined : onToggleSelect}
        disabled={isGrouped}
        style={[
          styles.selectTile,
          {
            borderColor,
            backgroundColor: selected ? hexToRgba(primaryColor, 0.08) : surface2,
          },
          isGrouped && styles.selectTileLocked,
        ]}
      >
        <Icon
          name={isGrouped ? "lock-closed" : selected ? "checkbox" : "square-outline"}
          size="md"
          color={isGrouped ? mutedColor : primaryColor}
        />
        <View style={settingsStyles.tileCopy}>
          <ThemedText style={settingsStyles.tileTitle} numberOfLines={1}>
            {table.name ?? t("admin.settings.tableRow.tableFallbackShort", { id: table.id })}
          </ThemedText>
          <View style={styles.seatsRow}>
            <Icon name="people-outline" size="xs" color={mutedColor} />
            <ThemedText style={[styles.seatsText, { color: mutedColor }]}>
              {t("admin.settings.tableRow.seatsCount", { count: table.seats })}
            </ThemedText>
            {isGrouped && group && (
              <View
                testID={`table-group-chip-${table.id}`}
                style={[
                  styles.groupChip,
                  styles.groupChipSelect,
                  { backgroundColor: hexToRgba(primaryColor, 0.12) },
                ]}
              >
                <Icon name="link" size={11} color={primaryColor} />
                <ThemedText style={[styles.groupChipText, { color: primaryColor }]}>
                  {group.label}
                </ThemedText>
              </View>
            )}
          </View>
        </View>
      </Pressable>
    );
  }

  if (!editing && deleteStep === "confirm") {
    return (
      <View
        style={[
          styles.confirmTile,
          {
            borderColor: hexToRgba(theme.colors.error, 0.4),
            backgroundColor: isDark
              ? hexToRgba(theme.colors.error, 0.1)
              : hexToRgba(theme.colors.error, 0.05),
          },
        ]}
      >
        <View style={settingsStyles.confirmCopy}>
          <Icon
            name="warning-outline"
            size={15}
            color={theme.colors.error}
            style={settingsStyles.confirmIcon}
          />
          <ThemedText style={settingsStyles.confirmText}>
            <ThemedText style={settingsStyles.confirmTextStrong}>
              {t("admin.settings.tableRow.deleteConfirmTitle", { name: tableName })}
            </ThemedText>{" "}
            {impactLoading
              ? t("admin.settings.tableRow.impactLoading")
              : impact && impact > 0
                ? t("admin.settings.tableRow.impactCount", { count: impact })
                : t("admin.settings.tableRow.impactUnknown")}{" "}
            {t("admin.settings.tableRow.cannotBeUndone")}
          </ThemedText>
        </View>
        <ButtonRow>
          <Button
            testID="table-delete-cancel-btn"
            variant="secondary"
            tone="neutral"
            size="md"
            onPress={cancelDelete}
            disabled={deleting}
          >
            {t("common.actions.cancel")}
          </Button>
          <Button
            testID="table-delete-confirm-btn"
            tone="danger"
            size="md"
            disabled={deleting}
            loading={deleting}
            onPress={confirmDelete}
          >
            {deleting
              ? t("admin.settings.tableRow.deleting")
              : t("admin.settings.tableRow.yesDelete")}
          </Button>
        </ButtonRow>
      </View>
    );
  }

  if (!editing) {
    return (
      <View style={[settingsStyles.tile, { backgroundColor: surface2, borderColor }]}>
        <View style={[settingsStyles.tileIcon, { backgroundColor: cardBg, borderColor }]}>
          <Icon name={group ? "link" : "grid-outline"} size="lg" color={primaryColor} />
        </View>

        <View style={settingsStyles.tileCopy}>
          <ThemedText style={settingsStyles.tileTitle} numberOfLines={1}>
            {table.name ?? t("admin.settings.tableRow.tableFallbackShort", { id: table.id })}
          </ThemedText>
          <View style={styles.rowSeatsRow}>
            <Icon name="people-outline" size="xs" color={mutedColor} />
            <ThemedText style={[styles.seatsText, { color: mutedColor }]}>
              {t("admin.settings.tableRow.seatsCount", { count: table.seats })}
            </ThemedText>
            {group && (
              <View
                testID={`table-group-chip-${table.id}`}
                style={[
                  styles.groupChip,
                  styles.groupChipRow,
                  { backgroundColor: hexToRgba(primaryColor, 0.14) },
                ]}
              >
                <Icon name="link" size={11} color={primaryColor} />
                <ThemedText style={[styles.groupChipText, { color: primaryColor }]}>
                  {group.label}
                </ThemedText>
                <Pressable
                  testID={`table-unlink-btn-${table.id}`}
                  onPress={onUnlink}
                  accessibilityRole="button"
                  accessibilityLabel={t("admin.settings.tableRow.removeFromGroupLabel", {
                    name: tableName,
                  })}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  style={styles.unlinkBtn}
                >
                  <Icon name="close" size="xs" color={primaryColor} />
                </Pressable>
              </View>
            )}
            {table.walkInOnly && (
              <View
                testID={`table-walk-in-chip-${table.id}`}
                style={[styles.groupChip, styles.walkInChip, { backgroundColor: surfaceMuted }]}
              >
                <Icon name="walk-outline" size={11} color={mutedColor} />
                <ThemedText style={[styles.groupChipText, { color: mutedColor }]}>
                  {t("admin.settings.tableRow.walkInOnlyChip")}
                </ThemedText>
              </View>
            )}
          </View>
        </View>

        {/* Trailing actions: every one is a named pill. The admin runs on tablets, often for
            staff who do not use the app daily, so a bare glyph is not enough of a label. */}
        <View style={styles.rowActions}>
          {onDragStart && onMoveByKeyboard && (
            <DragHandle
              testID={`table-drag-handle-${table.id}`}
              disabled={moveDisabled}
              dragging={dragging}
              onDragStart={onDragStart}
              onMoveByKeyboard={onMoveByKeyboard}
              onToggleKeyboardDrag={onToggleKeyboardDrag}
              onCancelKeyboardDrag={onCancelKeyboardDrag}
              tooltip={t("admin.settings.tableRow.reorder")}
              accessibilityLabel={t("admin.settings.tableRow.reorderLabel", { name: tableName })}
              accessibilityHint={t("admin.settings.tableRow.reorderHint")}
            />
          )}
          {!group && (
            <RowTextButton
              testID={`table-link-btn-${table.id}`}
              label={t("admin.settings.tableRow.combine")}
              icon="link-outline"
              color={primaryColor}
              onPress={onLink}
              accessibilityLabel={t("admin.settings.tableRow.combineLabel", { name: tableName })}
            />
          )}
          <RowTextButton
            testID={`table-edit-btn-${table.id}`}
            label={t("admin.settings.tableRow.edit")}
            icon="pencil-outline"
            color={mutedColor}
            onPress={() => {
              setDraftName(table.name ?? "");
              setDraftSeats(table.seats);
              setDraftWalkInOnly(!!table.walkInOnly);
              setEditing(true);
            }}
            accessibilityLabel={t("admin.settings.tableRow.editLabel", { name: tableName })}
          />
          <RowTextButton
            testID={`table-delete-btn-${table.id}`}
            label={t("admin.settings.tableRow.delete")}
            icon="trash-outline"
            color={theme.colors.error}
            onPress={startDelete}
            accessibilityLabel={t("admin.settings.tableRow.deleteLabel", { name: tableName })}
          />
        </View>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.editCard,
        {
          borderColor: primaryColor,
          backgroundColor: isDark ? hexToRgba(primaryColor, 0.08) : hexToRgba(primaryColor, 0.04),
        },
      ]}
    >
      <ThemedText style={[styles.editHeading, { color: primaryColor }]}>
        {t("admin.settings.tableRow.editingHeading", {
          name: table.name ?? t("admin.settings.tableRow.tableFallbackName", { id: table.id }),
        })}
      </ThemedText>
      <View style={styles.editFields}>
        <View style={styles.editNameField}>
          <ThemedText style={[styles.editFieldLabel, { color: mutedColor }]}>
            {t("admin.settings.tableRow.nameFieldLabel")}
          </ThemedText>
          <Input
            value={draftName}
            onChangeText={setDraftName}
            placeholder={t("admin.settings.tableRow.namePlaceholder")}
          />
        </View>
        <View style={styles.editSeatsField}>
          <ThemedText style={[styles.editFieldLabel, { color: mutedColor }]}>
            {t("admin.settings.tableRow.seatsFieldLabel")}
          </ThemedText>
          <Select
            selectedValue={draftSeats}
            onSelect={(v) => setDraftSeats(v as number)}
            options={buildSeatOptions()}
            placeholder={t("admin.settings.tableRow.seatsPlaceholder")}
          />
        </View>
      </View>
      <Pressable
        testID={`table-walk-in-toggle-${table.id}`}
        role="checkbox"
        aria-checked={draftWalkInOnly}
        accessibilityState={{ checked: draftWalkInOnly }}
        onPress={() => setDraftWalkInOnly((v) => !v)}
        style={styles.walkInToggle}
      >
        <Icon
          name={draftWalkInOnly ? "checkbox" : "square-outline"}
          size="md"
          color={primaryColor}
        />
        <View style={settingsStyles.tileCopy}>
          <ThemedText style={styles.walkInToggleLabel}>
            {t("admin.settings.tableRow.walkInOnlyLabel")}
          </ThemedText>
          <ThemedText style={[styles.seatsText, { color: mutedColor }]}>
            {t("admin.settings.tableRow.walkInOnlyHint")}
          </ThemedText>
        </View>
      </Pressable>
      <ButtonRow style={styles.editActions}>
        <Button
          variant="secondary"
          tone="neutral"
          size="md"
          onPress={() => setEditing(false)}
          accessibilityLabel={t("admin.settings.tableRow.cancelEditLabel", { name: tableName })}
        >
          {t("common.actions.cancel")}
        </Button>
        <Button
          size="md"
          disabled={saving}
          loading={saving}
          accessibilityLabel={t("admin.settings.tableRow.saveLabel", { name: tableName })}
          onPress={async () => {
            setSaving(true);
            const result = await updateTable(restaurantId, sectionId, table.id, {
              name: draftName.trim() || undefined,
              seats: draftSeats,
              walkInOnly: draftWalkInOnly,
            });
            setSaving(false);
            if (result) {
              onUpdated(result);
              setEditing(false);
            }
          }}
        >
          {saving ? t("common.status.saving") : t("admin.settings.tableRow.save")}
        </Button>
      </ButtonRow>
    </View>
  );
}
