import { StyleSheet } from "react-native";
import { theme } from "@/theme/theme";

/** The admin's one segmented control: Bookings' view and status switches, and the settings tabs. */
export const segmentedControl = StyleSheet.create({
  group: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignSelf: "flex-start",
    maxWidth: "100%",
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    overflow: "hidden",
  },
  segment: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.xs,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: theme.borderRadius.md,
  },
  label: { ...theme.typography.label },
});
