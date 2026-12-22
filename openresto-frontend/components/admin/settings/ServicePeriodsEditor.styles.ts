import { StyleSheet } from "react-native";
import { theme } from "@/theme/theme";

export const styles = StyleSheet.create({
  list: { gap: theme.spacing.sm },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing.xsm },
  nameField: { flexGrow: 1, flexBasis: 140, minWidth: 120 },
  times: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.xsm,
    flexGrow: 2,
    flexBasis: 220,
  },
  timeField: { flex: 1, minWidth: 84 },
  separator: { fontSize: 12 },
  lastBookingLabel: { fontSize: 11, fontWeight: "600", textTransform: "uppercase" },
  addButton: { alignSelf: "flex-start" },
});
