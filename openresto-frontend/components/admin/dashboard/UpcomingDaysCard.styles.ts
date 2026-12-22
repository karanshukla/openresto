import { StyleSheet } from "react-native";
import { theme } from "@/theme/theme";

export const styles = StyleSheet.create({
  card: { borderRadius: theme.borderRadius.card, borderWidth: 1, overflow: "hidden" },
  title: {
    ...theme.typography.h3,
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: theme.spacing.lg,
  },
  day: {
    borderTopWidth: 1,
    minHeight: 44,
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: theme.spacing.sm,
    flexDirection: "row",
    flexWrap: "wrap",
    alignContent: "center",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: theme.spacing.md,
  },
  date: { ...theme.typography.label },
  summary: { ...theme.typography.caption },
});
