import type { ViewStyle } from "react-native";
import { theme, type ThemeColors } from "@/theme/theme";

/**
 * Raised surface styling for native bottom sheets (`@gorhom/bottom-sheet`). Casts an upward
 * shadow (`theme.shadows.sheet`) on iOS and Material elevation on Android, paired with a crisp
 * top-edge border so the sheet separates cleanly from the page behind it in both themes.
 *
 * @see [NativeSheet.native.test.tsx](../../tests/components/common/NativeSheet.native.test.tsx)
 * — pins the upward shadow, Android elevation, and edge border on the sheet background.
 */
export function nativeSheetBackgroundStyle(colors: ThemeColors, isDark: boolean): ViewStyle {
  return {
    ...theme.shadows.sheet,
    backgroundColor: colors.card,
    borderTopLeftRadius: theme.borderRadius.modal,
    borderTopRightRadius: theme.borderRadius.modal,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: isDark ? colors.borderStrong : colors.border,
  };
}
