import { StyleSheet } from "react-native";
import { theme } from "@/theme/theme";

export const styles = StyleSheet.create({
  modeGroupStandalone: { alignSelf: "flex-start" },
  uniformTimes: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  // Capped to the same column width the Booking Settings pickers take, so a two-field row
  // doesn't stretch one time picker across half the card.
  uniformTimeField: {
    flexGrow: 1,
    flexBasis: 240,
    minWidth: 220,
    maxWidth: 420,
    gap: theme.spacing.xxs,
  },
  perDayList: { gap: theme.spacing.sm },
  perDayRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing.xsm,
  },
  periodsCell: { flex: 1, minWidth: 240 },
  perDayRowClosed: { opacity: 0.75 },
  dayChip: {
    width: 58,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    paddingVertical: 9,
    alignItems: "center",
  },
  dayChipLabel: { fontSize: 12, fontWeight: "600" },
  timeField: { flex: 1, minWidth: 96 },
  timeSeparator: { fontSize: 12 },
  lastBookingLabel: { fontSize: 11, fontWeight: "600", textTransform: "uppercase" },
  rowActions: { flexDirection: "row", alignItems: "center", gap: theme.spacing.xsm },
  splitButton: { alignSelf: "center" },
  copyBtn: {
    width: 32,
    height: 32,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  closedLabel: { flex: 1, fontSize: 12.5, fontStyle: "italic" },
});
