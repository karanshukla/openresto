import { StyleSheet } from "react-native";
import { theme } from "@/theme/theme";

export const styles = StyleSheet.create({
  bar: { flexDirection: "row", borderTopWidth: 1 },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 56,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  label: { ...theme.typography.captionSmall, fontWeight: "600" },
  dot: { position: "absolute", top: -2, right: -2, width: 8, height: 8, borderRadius: 4 },
});
