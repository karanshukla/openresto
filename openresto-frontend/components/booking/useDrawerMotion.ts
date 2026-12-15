import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Animated, PanResponder, Platform, type ViewInstance } from "react-native";
import { haptics } from "@/utils/haptics";
import { animateNode, EASE_ENTER, EASE_EXIT, prefersReducedMotion } from "@/utils/webAnimation";
import {
  SHEET_EXIT_DISTANCE,
  SIDE_ENTER_DISTANCE,
  SIDE_ENTER_MS,
  SIDE_EXIT_MS,
  shouldDismissSheet,
} from "@/utils/panelMotion";

export function useDrawerMotion({
  variant,
  showingWaitlist,
  onClose,
}: {
  variant: "side" | "sheet";
  showingWaitlist: boolean;
  onClose: () => void;
}) {
  // Drag-to-dismiss for the sheet. The responder is built once, so it reads onClose
  // through a ref rather than closing over a stale prop.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const dragY = useRef(new Animated.Value(0)).current;
  const backdropOpacity = useMemo(
    () =>
      dragY.interpolate({
        inputRange: [0, SHEET_EXIT_DISTANCE],
        outputRange: [1, 0],
        extrapolate: "clamp",
      }),
    [dragY]
  );
  // The drag and the exit only move a transform, which the native driver can run off the JS
  // thread; react-native-web has no such driver and warns when asked for one.
  const nativeDriver = Platform.OS !== "web";
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        // Only claim clearly-downward drags, so a horizontal swipe or a tap still reaches
        // the controls underneath.
        onMoveShouldSetPanResponder: (_e, g) => g.dy > 4 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_e, g) => {
          // Downward only — dragging up must not lift the sheet off its own bottom edge.
          if (g.dy > 0) dragY.setValue(g.dy);
        },
        onPanResponderRelease: (_e, g) => {
          if (shouldDismissSheet(g.dy, g.vy)) {
            haptics.press();
            Animated.timing(dragY, {
              toValue: SHEET_EXIT_DISTANCE,
              duration: prefersReducedMotion() ? 0 : 180,
              useNativeDriver: nativeDriver,
            }).start(({ finished }) => finished && onCloseRef.current());
          } else {
            Animated.spring(dragY, {
              toValue: 0,
              bounciness: 0,
              useNativeDriver: nativeDriver,
            }).start();
          }
        },
      }),
    [dragY, nativeDriver]
  );

  // A sheet unmounted mid-exit (e.g. the viewport crossing the compact breakpoint) must not
  // fire the exit animation's onClose against the replacement drawer.
  useEffect(() => () => dragY.stopAnimation(), [dragY]);

  // The panel owns its exit as well as its entrance: the page drops it from state the
  // moment onClose fires, so anything that wants an exit animation has to finish it
  // before handing control back.
  const sideRef = useRef<ViewInstance>(null);
  const sheetRef = useRef<ViewInstance>(null);
  useLayoutEffect(() => {
    if (variant === "side") {
      animateNode(
        sideRef.current,
        [
          { opacity: 0, transform: `translateX(${SIDE_ENTER_DISTANCE}px)` },
          { opacity: 1, transform: "none" },
        ],
        { duration: SIDE_ENTER_MS, easing: EASE_ENTER }
      );
    } else if (Platform.OS === "web") {
      // The Modal fades the dark backdrop in place while the sheet itself slides up.
      animateNode(
        sheetRef.current,
        [{ transform: "translateY(100%)" }, { transform: "translateY(0px)" }],
        { duration: SIDE_ENTER_MS, easing: EASE_ENTER }
      );
    }
  }, [variant]);

  const closeWithHaptic = useCallback(() => {
    haptics.selection();
    const done = () => onCloseRef.current();
    if (variant === "sheet") {
      Animated.timing(dragY, {
        toValue: SHEET_EXIT_DISTANCE,
        duration: prefersReducedMotion() ? 0 : 180,
        useNativeDriver: nativeDriver,
      }).start(({ finished }) => finished && done());
      return;
    }
    const exit = animateNode(
      sideRef.current,
      [
        { opacity: 1, transform: "none" },
        { opacity: 0, transform: `translateX(${SIDE_ENTER_DISTANCE}px)` },
      ],
      { duration: SIDE_EXIT_MS, easing: EASE_EXIT, fill: "forwards" }
    );
    // No animation to wait on where there is no DOM node, or under reduced motion.
    if (!exit) return done();
    exit.onfinish = done;
  }, [variant, dragY, nativeDriver]);

  // The side panel is a non-modal dialog spliced into the page, so it takes focus itself
  // and offers Escape; the list beside it deliberately stays interactive. Swapping the form
  // for the waitlist unmounts the button that had focus, so the panel takes it back then too.
  useEffect(() => {
    if (variant !== "side" || Platform.OS !== "web") return;
    (sideRef.current as unknown as HTMLElement | null)?.focus?.();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeWithHaptic();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [variant, closeWithHaptic, showingWaitlist]);

  return {
    dragY,
    backdropOpacity,
    panResponder,
    sideRef,
    sheetRef,
    closeWithHaptic,
  };
}
