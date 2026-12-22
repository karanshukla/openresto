import { StyleSheet } from "react-native";
import { theme } from "@/theme/theme";

export const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing.md,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    borderWidth: 1,
    borderRadius: theme.borderRadius.card,
  },
  copy: { flexGrow: 1, flexBasis: 160 },
  title: { ...theme.typography.bodyBold },
  sub: { ...theme.typography.caption, marginTop: 1 },
  actions: { flexDirection: "row", flexWrap: "wrap", flexShrink: 1, gap: theme.spacing.sm },
});
