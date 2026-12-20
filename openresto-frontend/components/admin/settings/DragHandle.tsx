import { useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { Icon } from "@/components/common/Icon";
import { useAppTheme } from "@/hooks/use-app-theme";
import { theme } from "@/theme/theme";

/**
 * Drag handle used to reorder sections and tables on the web admin.
 * Supports pointer dragging (mouse + touch) and ArrowUp / ArrowDown when focused.
 */
export function DragHandle({
  testID,
  accessibilityLabel,
  accessibilityHint,
  tooltip,
  disabled = false,
  dragging = false,
  onDragStart,
  onMoveByKeyboard,
  onToggleKeyboardDrag,
  onCancelKeyboardDrag,
}: {
  testID?: string;
  accessibilityLabel: string;
  accessibilityHint?: string;
  tooltip?: string;
  disabled?: boolean;
  dragging?: boolean;
  onDragStart: (clientY: number) => void;
  onMoveByKeyboard: (delta: -1 | 1) => void;
  onToggleKeyboardDrag?: () => void;
  onCancelKeyboardDrag?: () => void;
}) {
  const { colors, primaryColor, isDark } = useAppTheme();
  const [hovered, setHovered] = useState(false);

  const active = dragging || hovered;
  const handleColor = disabled ? colors.border : active ? primaryColor : colors.muted;
  const bg = disabled
    ? "transparent"
    : dragging
      ? `${primaryColor}22`
      : hovered
        ? isDark
          ? "rgba(255,255,255,0.08)"
          : "rgba(0,0,0,0.05)"
        : "transparent";

  const webProps = (
    Platform.OS === "web"
      ? {
          tabIndex: disabled ? -1 : 0,
          role: "button",
          "aria-label": accessibilityLabel,
          "aria-disabled": disabled || undefined,
          "aria-grabbed": dragging || undefined,
          onPointerEnter: () => setHovered(true),
          onPointerLeave: () => setHovered(false),
          onPointerDown: (e: {
            clientY?: number;
            nativeEvent?: { clientY?: number };
            preventDefault?: () => void;
          }) => {
            if (disabled) return;
            e.preventDefault?.();
            onDragStart(e.clientY ?? e.nativeEvent?.clientY ?? 0);
          },
          onKeyDown: (e: { key: string; preventDefault?: () => void }) => {
            if (disabled) return;
            if (e.key === " " || e.key === "Enter") {
              e.preventDefault?.();
              onToggleKeyboardDrag?.();
            } else if (e.key === "Escape" && dragging) {
              e.preventDefault?.();
              onCancelKeyboardDrag?.();
            } else if (e.key === "ArrowUp" && dragging) {
              e.preventDefault?.();
              onMoveByKeyboard(-1);
            } else if (e.key === "ArrowDown" && dragging) {
              e.preventDefault?.();
              onMoveByKeyboard(1);
            }
          },
        }
      : {}
  ) as Record<string, unknown>;

  const setTooltipRef = (node: unknown) => {
    if (Platform.OS !== "web" || !node) return;
    const domEl = node as { setAttribute?: (name: string, value: string) => void };
    if (disabled) {
      domEl.setAttribute?.("title", "");
    } else {
      domEl.setAttribute?.("title", tooltip ?? accessibilityLabel);
    }
  };

  return (
    <View
      ref={setTooltipRef}
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      style={[
        styles.handle,
        { backgroundColor: bg },
        Platform.OS === "web" &&
          ({
            cursor: disabled ? "default" : dragging ? "grabbing" : "grab",
            touchAction: "none",
            userSelect: "none",
          } as object),
      ]}
      {...webProps}
    >
      <Icon name="reorder-three" size={18} color={handleColor} />
    </View>
  );
}

const styles = StyleSheet.create({
  handle: {
    width: 32,
    height: 32,
    borderRadius: theme.borderRadius.md,
    alignItems: "center",
    justifyContent: "center",
  },
});
