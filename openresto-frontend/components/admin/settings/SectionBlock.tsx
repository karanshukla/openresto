import { useMemo, useState } from "react";
import { View, Pressable } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import {
  SectionDto,
  TableDto,
  TableGroupDto,
  deleteSection,
  addTable,
  fetchSectionDeleteImpact,
  createTableGroup,
  updateTableGroup,
  deleteTableGroup,
} from "@/api/restaurants";
import { reorderTables } from "@/api/admin";
import { TableRow, TableRowGroupContext } from "./TableRow";
import { AddRow } from "./AddRow";
import { SectionHeader } from "./SectionHeader";
import { SectionDeleteBanner } from "./SectionDeleteBanner";
import Button from "@/components/common/Button";
import { useAppTheme } from "@/hooks/use-app-theme";
import { useDragReorder } from "@/hooks/use-drag-reorder";
import { hexToRgba } from "@/utils/colors";
import { buildSeatOptions } from "@/utils/seatOptions";
import { styles as settingsStyles } from "./settings.styles";
import { styles } from "./SectionBlock.styles";
import Select from "@/components/common/Select";
import { Icon } from "@/components/common/Icon";

/**
 * Combined-seats window the server accepts for a member set: more than the largest member (else
 * combining gains nothing) and no more than their sum (pushing tables together can lose a cover
 * where the corners meet, never gain one). Mirrors ValidateCombinedSeats.
 */
function combinedSeatsRange(memberSeats: number[]) {
  return { min: Math.max(...memberSeats) + 1, max: memberSeats.reduce((a, b) => a + b, 0) };
}

export function SectionBlock({
  section,
  restaurantId,
  isDark,
  borderColor,
  mutedColor,
  groups,
  onSectionRenamed,
  onSectionDeleted,
  onTableAdded,
  onTableUpdated,
  onTableDeleted,
  onTablesReordered,
  onGroupsChanged,
  moveDisabled,
  dragging = false,
  collapsedForDrag = false,
  onDragStart,
  onMoveByKeyboard,
  onToggleKeyboardDrag,
  onCancelKeyboardDrag,
}: {
  section: SectionDto;
  restaurantId: number;
  isDark: boolean;
  borderColor: string;
  mutedColor: string;
  /** Restaurant-level combinable groups (#273); SectionBlock renders the ones touching this section. */
  groups: TableGroupDto[];
  onSectionRenamed: (name: string) => void;
  onSectionDeleted: () => void;
  onTableAdded: (t: TableDto) => void;
  onTableUpdated: (t: TableDto) => void;
  onTableDeleted: (id: number) => void;
  onTablesReordered?: (tables: TableDto[]) => void;
  /** Replace the restaurant's full group list after a create/update/delete/dissolve. */
  onGroupsChanged: (groups: TableGroupDto[]) => void;
  moveDisabled?: boolean;
  dragging?: boolean;
  /** Collapses the table list while a section is being dragged so tall blocks become compact headers. */
  collapsedForDrag?: boolean;
  onDragStart: (clientY: number) => void;
  onMoveByKeyboard: (delta: -1 | 1) => void;
  onToggleKeyboardDrag?: () => void;
  onCancelKeyboardDrag?: () => void;
}) {
  const { t } = useTranslation();
  const { primaryColor, colors } = useAppTheme();
  const surface2 = isDark ? "#252729" : "#f9fafb";
  const cardBg = colors.card;
  const totalSeats = section.tables.reduce((s, tbl) => s + tbl.seats, 0);

  // Two-step delete friction (#270) — same inline pattern as TableRow. `Delete…` reveals
  // an inline confirmation naming the consequence (incl. the count of future bookings that would lose
  // their section/table reference); a second explicit tap destroys. `impact` is best-effort.
  const [deleteStep, setDeleteStep] = useState<"idle" | "confirm">("idle");
  const [impact, setImpact] = useState<number | null>(null);
  const [impactLoading, setImpactLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Combinable groups (#273): selection mode & inline combined-seats edit.
  const [linkingFromId, setLinkingFromId] = useState<number | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [combining, setCombining] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState<number | null>(null);
  const [draftCombinedSeats, setDraftCombinedSeats] = useState("");
  const [reorderingTables, setReorderingTables] = useState(false);

  const handleTablesReorder = async (reordered: TableDto[]) => {
    if (reorderingTables) return;
    const previous = section.tables;
    onTablesReordered?.(reordered);
    setReorderingTables(true);
    const success = await reorderTables(
      section.id,
      reordered.map((tbl) => tbl.id)
    );
    setReorderingTables(false);
    if (!success) {
      onTablesReordered?.(previous);
    }
  };

  const tableDrag = useDragReorder({
    items: section.tables,
    disabled: reorderingTables || section.tables.length < 2,
    gap: 8,
    onReorder: handleTablesReorder,
  });

  const sectionTableIds = useMemo(
    () => new Set(section.tables.map((tbl) => tbl.id)),
    [section.tables]
  );

  const sectionGroups = useMemo(
    () => groups.filter((g) => g.members.some((m) => sectionTableIds.has(m.id))),
    [groups, sectionTableIds]
  );

  const tableIdToGroup = useMemo(() => {
    const map = new Map<number, TableGroupDto>();
    for (const g of groups) for (const m of g.members) map.set(m.id, g);
    return map;
  }, [groups]);

  /**
   * `g.name` is the admin-authored group label and `g.members`/`combinedSeats` are wire data
   * (persisted `TableGroup` fields) — only the surrounding chrome ("(N seats)", "Tables … (N
   * combined)") localizes.
   * @see [SectionBlock.test.tsx](../../../tests/components/admin/settings/SectionBlock.test.tsx)
   * — pins the section header's combinable-group count across locales.
   */
  function groupLabel(g: TableGroupDto): string {
    return g.name
      ? t("admin.settings.sectionBlock.namedGroupLabel", { name: g.name, seats: g.combinedSeats })
      : t("admin.settings.sectionBlock.unnamedGroupLabel", {
          members: g.members.map((m) => m.name ?? m.id).join(" + "),
          combined: g.combinedSeats,
        });
  }

  function groupContextFor(tableId: number): TableRowGroupContext | undefined {
    const g = tableIdToGroup.get(tableId);
    return g ? { id: g.id, label: groupLabel(g), combinedSeats: g.combinedSeats } : undefined;
  }

  const startLink = (tableId: number) => {
    setLinkingFromId(tableId);
    setSelectedIds(new Set([tableId]));
  };

  const cancelLink = () => {
    setLinkingFromId(null);
    setSelectedIds(new Set());
  };

  const toggleSelect = (tableId: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(tableId)) next.delete(tableId);
      else next.add(tableId);
      return next;
    });
  };

  const confirmCombine = async () => {
    const memberIds = Array.from(selectedIds);
    if (memberIds.length < 2) return;
    setCombining(true);
    const sumSeats = memberIds.reduce(
      (sum, id) => sum + (section.tables.find((tbl) => tbl.id === id)?.seats ?? 0),
      0
    );
    const created = await createTableGroup(restaurantId, {
      members: memberIds,
      combinedSeats: sumSeats,
    });
    setCombining(false);
    if (created) {
      onGroupsChanged([...groups, created]);
      cancelLink();
    }
  };

  const handleUnlink = async (tableId: number) => {
    const g = tableIdToGroup.get(tableId);
    if (!g) return;
    const remaining = g.members.filter((m) => m.id !== tableId).map((m) => m.id);
    if (remaining.length < 2) {
      const ok = await deleteTableGroup(restaurantId, g.id);
      if (ok) onGroupsChanged(groups.filter((x) => x.id !== g.id));
    } else {
      const { min, max } = combinedSeatsRange(
        g.members.filter((m) => remaining.includes(m.id)).map((m) => m.seats)
      );
      const updated = await updateTableGroup(restaurantId, g.id, {
        name: g.name ?? null,
        members: remaining,
        combinedSeats: Math.min(Math.max(g.combinedSeats, min), max),
      });
      if (updated) onGroupsChanged(groups.map((x) => (x.id === g.id ? updated : x)));
    }
  };

  const saveCombinedSeats = async (groupId: number) => {
    const seats = parseInt(draftCombinedSeats, 10);
    const g = groups.find((x) => x.id === groupId);
    if (isNaN(seats) || seats < 1 || !g) return;
    const updated = await updateTableGroup(restaurantId, groupId, {
      name: g.name ?? null,
      members: g.members.map((m) => m.id),
      combinedSeats: seats,
    });
    if (updated) onGroupsChanged(groups.map((x) => (x.id === groupId ? updated : x)));
    setEditingGroupId(null);
  };

  const startSectionDelete = async () => {
    setDeleteStep("confirm");
    setImpact(null);
    setImpactLoading(true);
    const result = await fetchSectionDeleteImpact(restaurantId, section.id);
    setImpact(result?.bookings ?? null);
    setImpactLoading(false);
  };

  const cancelSectionDelete = () => {
    setDeleteStep("idle");
    setImpact(null);
    setImpactLoading(false);
  };

  const confirmSectionDelete = async () => {
    setDeleting(true);
    const success = await deleteSection(restaurantId, section.id);
    setDeleting(false);
    if (success) onSectionDeleted();
  };

  const inSelectionMode = linkingFromId !== null;
  const editingGroup = editingGroupId !== null ? groups.find((x) => x.id === editingGroupId) : null;

  return (
    <View
      style={[settingsStyles.sectionBlock, styles.card, { borderColor, backgroundColor: surface2 }]}
    >
      <SectionHeader
        section={section}
        restaurantId={restaurantId}
        totalSeats={totalSeats}
        groupCount={sectionGroups.length}
        moveDisabled={moveDisabled}
        dragging={dragging}
        deleteConfirmOpen={deleteStep === "confirm"}
        cardBg={cardBg}
        borderColor={borderColor}
        mutedColor={mutedColor}
        primaryColor={primaryColor}
        onDragStart={onDragStart}
        onMoveByKeyboard={onMoveByKeyboard}
        onToggleKeyboardDrag={onToggleKeyboardDrag}
        onCancelKeyboardDrag={onCancelKeyboardDrag}
        onRenamed={onSectionRenamed}
        onStartDelete={startSectionDelete}
      />

      {!collapsedForDrag && (
        <>
          {deleteStep === "confirm" && (
            <SectionDeleteBanner
              sectionName={section.name}
              impact={impact}
              impactLoading={impactLoading}
              deleting={deleting}
              isDark={isDark}
              borderColor={borderColor}
              onCancel={cancelSectionDelete}
              onConfirm={confirmSectionDelete}
            />
          )}

          {inSelectionMode && (
            <View
              style={[
                styles.selectionBar,
                {
                  borderBottomColor: borderColor,
                  backgroundColor: isDark
                    ? hexToRgba(primaryColor, 0.1)
                    : hexToRgba(primaryColor, 0.06),
                },
              ]}
            >
              <ThemedText style={[styles.selectionLabel, { color: primaryColor }]}>
                {t("admin.settings.sectionBlock.selectToCombine", {
                  source:
                    section.tables.find((tbl) => tbl.id === linkingFromId)?.name ??
                    t("admin.settings.tableRow.tableFallbackShort", { id: linkingFromId }),
                  count: selectedIds.size,
                })}
              </ThemedText>
              <Button
                variant="secondary"
                tone="neutral"
                size="md"
                onPress={cancelLink}
                disabled={combining}
                accessibilityLabel={t("admin.settings.sectionBlock.cancelCombineLabel")}
              >
                {t("common.actions.cancel")}
              </Button>
              <Button
                testID="section-combine-btn"
                size="md"
                disabled={selectedIds.size < 2 || combining}
                loading={combining}
                onPress={confirmCombine}
              >
                {t("admin.settings.sectionBlock.combine")}
              </Button>
            </View>
          )}

          {editingGroup && (
            <View
              style={[
                styles.groupEditBar,
                {
                  borderBottomColor: borderColor,
                  backgroundColor: isDark
                    ? hexToRgba(primaryColor, 0.1)
                    : hexToRgba(primaryColor, 0.06),
                },
              ]}
            >
              <ThemedText style={[styles.groupEditLabel, { color: primaryColor }]}>
                {t("admin.settings.sectionBlock.editCombinedSeatsHeading", {
                  label: groupLabel(editingGroup),
                })}
              </ThemedText>
              <View style={styles.groupEditRow}>
                <View style={styles.groupEditSelect}>
                  <Select
                    selectedValue={parseInt(draftCombinedSeats, 10) || undefined}
                    onSelect={(v) => setDraftCombinedSeats(String(v))}
                    options={(() => {
                      const { min, max } = combinedSeatsRange(
                        editingGroup.members.map((m) => m.seats)
                      );
                      return buildSeatOptions(min, max);
                    })()}
                    placeholder={String(editingGroup.combinedSeats)}
                  />
                </View>
                <Button
                  variant="secondary"
                  tone="neutral"
                  size="md"
                  onPress={() => setEditingGroupId(null)}
                  accessibilityLabel={t("admin.settings.sectionBlock.cancelEditCombinedLabel")}
                >
                  {t("common.actions.cancel")}
                </Button>
                <Button
                  testID="group-save-combined-btn"
                  size="md"
                  onPress={() => saveCombinedSeats(editingGroup.id)}
                >
                  {t("admin.settings.sectionBlock.save")}
                </Button>
              </View>
            </View>
          )}

          <View ref={tableDrag.containerRef} style={styles.tableList}>
            {section.tables.map((tbl, index) => {
              const isTableDragging = tableDrag.draggingIndex === index;
              const offsetY = tableDrag.getItemOffsetY(index);
              return (
                <View
                  key={tbl.id}
                  ref={tableDrag.registerItemRef(index)}
                  style={[
                    {
                      transform: [{ translateY: offsetY }],
                    },
                    isTableDragging && {
                      zIndex: 10,
                      opacity: 0.94,
                    },
                  ]}
                >
                  <TableRow
                    table={tbl}
                    restaurantId={restaurantId}
                    sectionId={section.id}
                    isDark={isDark}
                    borderColor={isTableDragging ? primaryColor : borderColor}
                    onUpdated={onTableUpdated}
                    onDeleted={() => onTableDeleted(tbl.id)}
                    group={groupContextFor(tbl.id)}
                    onLink={() => startLink(tbl.id)}
                    onUnlink={() => handleUnlink(tbl.id)}
                    selectionMode={inSelectionMode}
                    selected={selectedIds.has(tbl.id)}
                    onToggleSelect={() => toggleSelect(tbl.id)}
                    disabledInSelection={!!tableIdToGroup.get(tbl.id)}
                    moveDisabled={reorderingTables || section.tables.length < 2}
                    dragging={isTableDragging}
                    onDragStart={(clientY) => tableDrag.startDrag(index, clientY)}
                    onMoveByKeyboard={(delta) => tableDrag.moveByKeyboard(index, delta)}
                    onToggleKeyboardDrag={() => tableDrag.toggleKeyboardDrag(index)}
                    onCancelKeyboardDrag={tableDrag.cancelDrag}
                  />
                </View>
              );
            })}
            {section.tables.length === 0 && (
              <View style={[settingsStyles.emptyState, { borderColor }]}>
                <Icon name="grid-outline" size={22} color={mutedColor} />
                <ThemedText style={[settingsStyles.emptyStateText, { color: mutedColor }]}>
                  {t("admin.settings.sectionBlock.noTablesYet")}
                </ThemedText>
              </View>
            )}
          </View>

          {sectionGroups.map((g) => (
            <Pressable
              key={`group-edit-${g.id}`}
              testID={`group-edit-btn-${g.id}`}
              accessibilityRole="button"
              accessibilityLabel={t("admin.settings.sectionBlock.editGroupSeatsLabel", {
                label: groupLabel(g),
              })}
              style={[
                styles.groupEditTrigger,
                {
                  borderColor: hexToRgba(primaryColor, 0.4),
                  backgroundColor: hexToRgba(primaryColor, 0.06),
                },
              ]}
              onPress={() => {
                setEditingGroupId(g.id);
                setDraftCombinedSeats(String(g.combinedSeats));
              }}
            >
              <Icon name="create-outline" size={13} color={primaryColor} />
              <ThemedText style={[styles.groupEditTriggerText, { color: primaryColor }]}>
                {t("admin.settings.sectionBlock.editGroupSeatsTrigger", { label: groupLabel(g) })}
              </ThemedText>
            </Pressable>
          ))}

          <View style={styles.addTableRow}>
            <AddRow
              label={t("admin.settings.sectionBlock.addTable")}
              placeholder={t("admin.settings.sectionBlock.addTablePlaceholder")}
              extraPlaceholder={t("admin.settings.sectionBlock.seatsPlaceholder")}
              extraOptions={buildSeatOptions()}
              onAdd={async (name, extra) => {
                const seats = parseInt(extra ?? "2", 10);
                const result = await addTable(restaurantId, section.id, {
                  name,
                  seats: isNaN(seats) ? 2 : seats,
                });
                if (result) onTableAdded(result);
              }}
            />
          </View>
        </>
      )}
    </View>
  );
}
