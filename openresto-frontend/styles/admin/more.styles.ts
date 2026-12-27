import { StyleSheet } from "react-native";
import { theme } from "@/theme/theme";

export const styles = StyleSheet.create({
  container: { padding: theme.spacing.lg, gap: theme.spacing.lg },
  card: { borderRadius: theme.borderRadius.card, borderWidth: 1, overflow: "hidden" },
  identity: { padding: theme.spacing.lg, gap: 2 },
  name: { ...theme.typography.bodyBold },
  role: { ...theme.typography.caption },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.md,
    minHeight: 52,
    paddingHorizontal: theme.spacing.lg,
    borderTopWidth: 1,
  },
  rowLabel: { ...theme.typography.body, flex: 1 },
  count: { ...theme.typography.bodyBold },
});
