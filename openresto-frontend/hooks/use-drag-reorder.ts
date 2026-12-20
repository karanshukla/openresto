import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Platform, type ViewInstance } from "react-native";

export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) {
    return items;
  }
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

interface SlotMetrics {
  top: number;
  height: number;
}

interface DragState {
  index: number;
  target: number;
  offsetY: number;
  itemHeight: number;
}

function getElementRect(el: ViewInstance | null): SlotMetrics | null {
  const rect = (
    el as unknown as { getBoundingClientRect?: () => SlotMetrics } | null
  )?.getBoundingClientRect?.();
  return rect && rect.height > 0 ? { top: rect.top, height: rect.height } : null;
}

function measureSlots(refs: (ViewInstance | null)[], count: number): SlotMetrics[] {
  return Array.from(
    { length: count },
    (_, i) => getElementRect(refs[i] ?? null) ?? { top: 0, height: 0 }
  );
}

function findScrollParent(el: HTMLElement | null): HTMLElement | null {
  let node = el?.parentElement ?? null;
  while (node) {
    const overflowY = window.getComputedStyle(node).overflowY;
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

function getScrollTop(scrollParent: HTMLElement | null): number {
  return scrollParent ? scrollParent.scrollTop : window.scrollY;
}

const EDGE_SCROLL_ZONE = 64;
const EDGE_SCROLL_MAX_SPEED = 14;

function getEdgeScrollSpeed(clientY: number, scrollParent: HTMLElement | null): number {
  const rect = scrollParent?.getBoundingClientRect();
  const top = rect?.top ?? 0;
  const bottom = rect?.bottom ?? window.innerHeight;
  if (clientY < top + EDGE_SCROLL_ZONE) {
    const ratio = Math.min(1, (top + EDGE_SCROLL_ZONE - clientY) / EDGE_SCROLL_ZONE);
    return -ratio * EDGE_SCROLL_MAX_SPEED;
  }
  if (clientY > bottom - EDGE_SCROLL_ZONE) {
    const ratio = Math.min(1, (clientY - (bottom - EDGE_SCROLL_ZONE)) / EDGE_SCROLL_ZONE);
    return ratio * EDGE_SCROLL_MAX_SPEED;
  }
  return 0;
}

function adjustScroll(scrollParent: HTMLElement | null, deltaY: number) {
  if (deltaY === 0 || typeof window === "undefined") return;
  if (scrollParent) scrollParent.scrollTop += deltaY;
  else window.scrollBy(0, deltaY);
}

function clampOffset(rawOffset: number, slots: SlotMetrics[], index: number): number {
  const from = slots[index];
  const first = slots[0];
  const last = slots[slots.length - 1];
  if (!from?.height || !first?.height || !last?.height) return rawOffset;
  return Math.max(
    first.top - from.top,
    Math.min(last.top + last.height - (from.top + from.height), rawOffset)
  );
}

function findTargetIndex(slots: SlotMetrics[], index: number, handleY: number): number {
  let next = index;
  for (let i = 0; i < slots.length; i++) {
    if (i === index || slots[i].height === 0) continue;
    if (i < index && handleY < slots[i].top + slots[i].height) return i;
    if (i > index && handleY > slots[i].top) next = i;
  }
  return next;
}

/**
 * Web pointer-event and keyboard drag-and-drop reordering for vertical lists (admin UI is web-only).
 * Shifts sibling items via translateY so the blank gap visually follows the dragged item,
 * and keeps the grabbed item pinned to its viewport Y across auto-collapse and drop.
 */
export function useDragReorder<T>({
  items,
  disabled = false,
  gap = 0,
  onReorder,
  onSpacerChange,
}: {
  items: T[];
  disabled?: boolean;
  gap?: number;
  onReorder: (reordered: T[]) => void;
  onSpacerChange?: (height: number) => void;
}) {
  const containerRef = useRef<ViewInstance>(null);
  const itemRefs = useRef<(ViewInstance | null)[]>([]);
  const latestRef = useRef({ items, onReorder, onSpacerChange });
  const cleanupRef = useRef<(() => void) | null>(null);
  const slotsRef = useRef<SlotMetrics[]>([]);
  const scrollParentRef = useRef<HTMLElement | null>(null);
  const scrollOriginRef = useRef<number | null>(null);
  const dragRef = useRef<{ index: number; target: number; keyboard: boolean } | null>(null);
  const pendingCollapseRef = useRef<{ index: number; initialItemTop: number } | null>(null);
  const pendingRestoreRef = useRef<{ targetIndex: number; dropItemTop: number } | null>(null);

  const [drag, setDrag] = useState<DragState | null>(null);

  useEffect(() => {
    latestRef.current = { items, onReorder, onSpacerChange };
  }, [items, onReorder, onSpacerChange]);

  useEffect(
    () => () => {
      cleanupRef.current?.();
      latestRef.current.onSpacerChange?.(0);
    },
    []
  );

  const registerItemRef = useCallback(
    (index: number) => (node: ViewInstance | null) => {
      itemRefs.current[index] = node;
    },
    []
  );

  const resetDragState = useCallback(() => {
    dragRef.current = null;
    slotsRef.current = [];
    scrollOriginRef.current = null;
    pendingCollapseRef.current = null;
    setDrag(null);
    latestRef.current.onSpacerChange?.(0);
  }, []);

  const beginDrag = useCallback((index: number, keyboard: boolean, fallbackTop = 0) => {
    const { items: current, onSpacerChange: setSpacer } = latestRef.current;
    const initialContainerHeight = getElementRect(containerRef.current)?.height ?? 0;
    const initialItemTop = getElementRect(itemRefs.current[index] ?? null)?.top ?? fallbackTop;
    scrollParentRef.current =
      typeof window !== "undefined"
        ? findScrollParent(containerRef.current as unknown as HTMLElement | null)
        : null;

    const slots = measureSlots(itemRefs.current, current.length);
    slotsRef.current = slots;
    dragRef.current = { index, target: index, keyboard };
    // Reserve the pre-collapse height in the same commit as collapse so the browser
    // doesn't clamp scrollTop before useLayoutEffect pins the grabbed item in place.
    pendingCollapseRef.current = { index, initialItemTop };
    setDrag({ index, target: index, offsetY: 0, itemHeight: slots[index]?.height ?? 0 });
    setSpacer?.(initialContainerHeight);
  }, []);

  const finishDrag = useCallback(
    (from: number, to: number, commit: boolean) => {
      const { items: current, onReorder: reorder, onSpacerChange: setSpacer } = latestRef.current;
      // Only restore scroll when the list collapses/expands on drag (e.g. sections);
      // for non-collapsing lists (tables), using the floating rect jumps the page on drop.
      if (setSpacer) {
        const dropItemTop = getElementRect(itemRefs.current[from] ?? null)?.top;
        if (dropItemTop !== undefined) pendingRestoreRef.current = { targetIndex: to, dropItemTop };
      }
      resetDragState();
      if (commit && to !== from) reorder(moveItem(current, from, to));
    },
    [resetDragState]
  );

  useLayoutEffect(() => {
    const scrollParent = scrollParentRef.current;
    const collapse = pendingCollapseRef.current;
    if (collapse && drag?.index === collapse.index) {
      pendingCollapseRef.current = null;
      const collapsedRect = getElementRect(itemRefs.current[collapse.index] ?? null);
      if (collapsedRect) adjustScroll(scrollParent, collapsedRect.top - collapse.initialItemTop);
      // Snapshot scrollTop after collapse adjustment so only subsequent user scrolling offsets the drag.
      scrollOriginRef.current = getScrollTop(scrollParent);
      const nextSlots = measureSlots(itemRefs.current, latestRef.current.items.length);
      slotsRef.current = nextSlots;
      const height = nextSlots[collapse.index]?.height ?? 0;
      if (height > 0) setDrag((prev) => (prev ? { ...prev, itemHeight: height } : null));
      return;
    }

    const restore = pendingRestoreRef.current;
    if (restore && drag === null) {
      pendingRestoreRef.current = null;
      const expandedRect = getElementRect(itemRefs.current[restore.targetIndex] ?? null);
      if (expandedRect) adjustScroll(scrollParent, expandedRect.top - restore.dropItemTop);
    }
  }, [drag, items]);

  const cancelDrag = useCallback(() => {
    if (cleanupRef.current) cleanupRef.current();
    else if (dragRef.current?.keyboard) resetDragState();
  }, [resetDragState]);

  const toggleKeyboardDrag = useCallback(
    (index: number) => {
      if (disabled || latestRef.current.items.length < 2) return;
      if (dragRef.current?.keyboard && dragRef.current.index === index) {
        finishDrag(index, dragRef.current.target, true);
        return;
      }
      cleanupRef.current?.();
      beginDrag(index, true);
    },
    [disabled, beginDrag, finishDrag]
  );

  const getItemOffsetY = useCallback(
    (index: number): number => {
      if (!drag) return 0;
      if (index === drag.index) return drag.offsetY;
      const shift = drag.itemHeight + gap;
      if (drag.index < drag.target && index > drag.index && index <= drag.target) return -shift;
      if (drag.index > drag.target && index >= drag.target && index < drag.index) return shift;
      return 0;
    },
    [drag, gap]
  );

  const moveByKeyboard = useCallback(
    (index: number, delta: -1 | 1) => {
      const active = dragRef.current;
      if (disabled || !active?.keyboard || active.index !== index) return;
      const nextTarget = Math.max(
        0,
        Math.min(latestRef.current.items.length - 1, active.target + delta)
      );
      if (nextTarget === active.target) return;
      active.target = nextTarget;

      const from = slotsRef.current[index];
      const to = slotsRef.current[nextTarget];
      setDrag((prev) =>
        prev
          ? {
              ...prev,
              target: nextTarget,
              offsetY:
                from?.height && to?.height
                  ? to.top - from.top
                  : (nextTarget - index) * (prev.itemHeight + gap),
            }
          : null
      );
    },
    [disabled, gap]
  );

  const startDrag = useCallback(
    (index: number, clientY: number) => {
      if (Platform.OS !== "web" || disabled || latestRef.current.items.length < 2) return;
      cleanupRef.current?.();

      let lastClientY = clientY;
      let autoScrollRaf = 0;
      beginDrag(index, false, clientY);
      const scrollParent = scrollParentRef.current;
      const scrollTarget: HTMLElement | Window = scrollParent ?? window;
      const controller = new AbortController();

      const updatePosition = () => {
        const scrollDelta =
          scrollOriginRef.current !== null
            ? getScrollTop(scrollParent) - scrollOriginRef.current
            : 0;
        const slots = slotsRef.current;
        const offsetY = clampOffset(lastClientY - clientY + scrollDelta, slots, index);
        const target = findTargetIndex(slots, index, clientY + offsetY);
        if (dragRef.current) dragRef.current.target = target;
        setDrag((prev) => (prev ? { ...prev, target, offsetY } : null));
      };

      const tickAutoScroll = () => {
        const speed = getEdgeScrollSpeed(lastClientY, scrollParent);
        if (speed === 0) {
          autoScrollRaf = 0;
          return;
        }
        const before = getScrollTop(scrollParent);
        adjustScroll(scrollParent, speed);
        if (getScrollTop(scrollParent) === before) {
          autoScrollRaf = 0;
          return;
        }
        updatePosition();
        autoScrollRaf = window.requestAnimationFrame(tickAutoScroll);
      };

      const ensureAutoScroll = () => {
        if (!autoScrollRaf && getEdgeScrollSpeed(lastClientY, scrollParent) !== 0) {
          autoScrollRaf = window.requestAnimationFrame(tickAutoScroll);
        }
      };

      const finish = (commit: boolean) => {
        if (autoScrollRaf) window.cancelAnimationFrame(autoScrollRaf);
        controller.abort();
        cleanupRef.current = null;
        finishDrag(index, dragRef.current?.target ?? index, commit);
      };

      const { signal } = controller;
      window.addEventListener(
        "pointermove",
        (e: PointerEvent) => {
          lastClientY = e.clientY;
          updatePosition();
          ensureAutoScroll();
        },
        { signal }
      );
      window.addEventListener("pointerup", () => finish(true), { signal });
      window.addEventListener("pointercancel", () => finish(false), { signal });
      window.addEventListener(
        "keydown",
        (e: KeyboardEvent) => e.key === "Escape" && finish(false),
        {
          signal,
        }
      );
      scrollTarget.addEventListener("scroll", updatePosition, { passive: true, signal });
      cleanupRef.current = () => finish(false);
    },
    [disabled, beginDrag, finishDrag]
  );

  return {
    containerRef,
    registerItemRef,
    draggingIndex: drag?.index ?? null,
    targetIndex: drag?.target ?? null,
    dragOffsetY: drag?.offsetY ?? 0,
    isDragging: drag !== null,
    getItemOffsetY,
    startDrag,
    toggleKeyboardDrag,
    cancelDrag,
    moveByKeyboard,
  };
}
