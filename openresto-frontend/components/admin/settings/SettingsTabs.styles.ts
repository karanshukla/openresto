import { StyleSheet } from "react-native";
import { theme } from "@/theme/theme";

export const styles = StyleSheet.create({
  bar: { flexDirection: "row", flexWrap: "wrap", borderBottomWidth: 1 },
  tab: {
    minHeight: theme.a11y.minTouchTarget,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.lg,
    borderBottomWidth: 3,
    borderBottomColor: "transparent",
    marginBottom: -1,
  },
  panel: { gap: theme.spacing.lg },
  panelHidden: { display: "none" },
  label: { ...theme.typography.bodyBold },
});
