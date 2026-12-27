import { StyleSheet } from "react-native";
import { theme } from "@/theme/theme";

export const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.md,
    minHeight: 64,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
  },
  time: { ...theme.typography.label, fontWeight: "700", minWidth: 64 },
  info: { flex: 1, minWidth: 0, gap: 2 },
  guest: { ...theme.typography.bodyBold },
  meta: { ...theme.typography.caption },
});
