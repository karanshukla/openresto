import { Platform, StyleSheet } from "react-native";
import { theme } from "@/theme/theme";

const ownsTheGesture = Platform.OS === "web" ? ({ touchAction: "none" } as object) : null;
/**
 * At the top of the body a downward drag belongs to the sheet, so the browser's own rubber band
 * on the scroller would move the content under the same finger that is moving the sheet.
 */
const noOverscroll = Platform.OS === "web" ? ({ overscrollBehavior: "none" } as object) : null;

export const styles = StyleSheet.create({
  // The side panel fills whatever column the caller gives it. It used to carry its own
  // fixed width, which left a dead gutter between the panel and the edge of a wider
  // column — sizing is the layout's business, not the panel's.
  side: {
    width: "100%",
    gap: theme.spacing.sm,
  },
  sheetRoot: { flex: 1, justifyContent: "flex-end" },
  backdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    ...ownsTheGesture,
    ...(Platform.OS === "web" ? ({ backdropFilter: "blur(2px)" } as object) : null),
  },
  backdropFill: {
    flex: 1,
  },
  sheet: {
    // The sheet grows with its content up to the cap, then the body scrolls inside it.
    // flexShrink on the scroller is what lets it give way at the cap instead of forcing
    // the sheet past it.
    maxHeight: "88%",
    borderTopWidth: 1,
    borderTopLeftRadius: theme.borderRadius.modal,
    borderTopRightRadius: theme.borderRadius.modal,
    overflow: "hidden",
    ...theme.shadows.sheet,
  },
  // Dragging down is the only way out of this sheet — it carries no close button — so the
  // handle's strip is padded out to the 44px touch target rather than the 24px that hugging
  // the bar gives, and spans the full width so the grab doesn't have to be aimed.
  grabberArea: {
    paddingTop: theme.spacing.lg,
    paddingBottom: theme.spacing.xxl,
    alignItems: "center",
    ...ownsTheGesture,
  },
  grabber: { width: 40, height: 4, borderRadius: 2 },
  sheetScroll: { flexShrink: 1, ...noOverscroll },
  sheetBody: {
    paddingHorizontal: theme.spacing.lg,
    paddingBottom: theme.spacing.xl,
    gap: theme.spacing.sm,
  },
});
