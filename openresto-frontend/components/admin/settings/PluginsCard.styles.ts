import { StyleSheet } from "react-native";
import { theme } from "@/theme/theme";

export const styles = StyleSheet.create({
  list: { gap: theme.spacing.sm },
  pluginTile: { alignItems: "flex-start" },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing.xs,
  },
  metaRow: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm, marginTop: 4 },
  metaText: { fontSize: 12 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.xs, marginTop: 6 },
  badge: {
    paddingHorizontal: theme.spacing.xs,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.sm,
  },
  badgeText: { fontSize: 11, fontWeight: "700" },
  toggleChip: {
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xs,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
  },
  toggleChipText: { fontSize: 12, fontWeight: "600" },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing.xs,
    marginTop: theme.spacing.sm,
  },
  disabledRow: { opacity: 0.72 },
  deliveryList: { gap: theme.spacing.xs, marginTop: theme.spacing.sm },
  deliveryRow: {
    padding: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing.xs,
  },
  deliveryInfo: { flex: 1, minWidth: 180, gap: 2 },
  deliveryTitle: { fontSize: 13, fontWeight: "600" },
  deliverySub: { fontSize: 11 },
  filterRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.xs,
  },
});
