import { StyleSheet } from "react-native";
import { theme } from "@/theme/theme";

export const styles = StyleSheet.create({
  root: { gap: theme.spacing.sm },
  rootDense: { flexShrink: 1 },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: theme.spacing.xl,
    rowGap: theme.spacing.md,
  },
  copy: { flexGrow: 1, flexBasis: 160 },
  name: { ...theme.typography.bodyBold },
  sub: { ...theme.typography.caption },
  group: { gap: theme.spacing.xs },
  groupDense: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing.sm,
  },
  denseButton: { paddingVertical: theme.spacing.xsm, paddingHorizontal: theme.spacing.md },
  caption: { ...theme.typography.caption, fontWeight: "600" },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
  outcome: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.sm,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    paddingLeft: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
  },
  outcomeCopy: { flex: 1, gap: 2 },
});
