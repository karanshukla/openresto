import React, { useState, useMemo, useRef, useEffect } from "react";
import {
  View,
  Pressable,
  ScrollView,
  NativeSyntheticEvent,
  NativeScrollEvent,
  Platform,
  type ScrollViewInstance,
} from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "../themed-text";
import { TimeSlotDto } from "@/api/availability";
import { useAppTheme } from "@/hooks/use-app-theme";
import { Icon } from "@/components/common/Icon";
import { IconButton } from "@/components/common/IconButton";
import TimePicker from "@/components/common/TimePicker";
import { parseTimeMinutes } from "@/utils/clockTime";
import { getNowInTimezone } from "@/utils/date";
import {
  bookingSlotToServiceDayMinutes,
  bookingTimeWindows,
  type ServicePeriod,
} from "@/utils/openingHours";
import { DEFAULT_PERIOD_NAMES, periodLabel } from "@/utils/servicePeriods";
import { haptics } from "@/utils/haptics";
import { styles } from "./PopularTimesPicker.styles";

interface PopularTimesPickerProps {
  slots: TimeSlotDto[];
  /** The day's named periods, which become the tabs. Empty or absent means Lunch and Dinner. */
  periods?: ServicePeriod[];
  selectedTime: string;
  onSelectTime: (time: string) => void;
  selectedDate?: string;
  timezone?: string;
  /** Bounds, step, and past-slot cutoff for the dropdown shown under the "Other" tab. */
  minTime?: string;
  maxTime?: string;
  intervalMinutes?: number;
  hideBeforeMinutes?: number;
  /**
   * Wrap the chips onto multiple rows instead of scrolling them horizontally. The
   * booking drawer is only 460px wide, where the scroller's overlay arrow lands on
   * top of the last chip and hides half the times behind a swipe.
   */
  wrap?: boolean;
}

/** The tab holding the full time dropdown. Not a word, so no period can be named the same. */
const OTHER_TAB = "__other__";

/**
 * Guest booking time selector: a tab per service period (Lunch and Dinner until the location names
 * its own) shows the available start-time pills, while "Other"
 * reveals the interval-aligned time dropdown (issue #577) instead of a wall of chips or a second
 * always-visible dropdown.
 *
 * @see [PopularTimesPicker.test.tsx](../../tests/components/PopularTimesPicker.test.tsx) — pins
 * the per-period pill filtering, that custom periods replace Lunch and Dinner, the "Other" tab dropdown, and category auto-fallback.
 */
export default function PopularTimesPicker({
  slots,
  periods = [],
  selectedTime,
  onSelectTime,
  selectedDate,
  timezone,
  minTime,
  maxTime,
  intervalMinutes,
  hideBeforeMinutes,
  wrap = false,
}: PopularTimesPickerProps) {
  const { colors, primaryColor: PRIMARY } = useAppTheme();
  const { t } = useTranslation();
  const names = periods.length > 0 ? periods.map((p) => p.name ?? "") : DEFAULT_PERIOD_NAMES;
  const categories = [...names, OTHER_TAB];
  const [chosenCategory, setActiveCategory] = useState(names[0]);
  // The tabs change with the date, and the one that was open may not exist on the new day.
  const activeCategory = categories.includes(chosenCategory) ? chosenCategory : names[0];
  const userSelectedTabRef = useRef(false);

  const categoryLabel = (cat: string): string =>
    cat === OTHER_TAB ? t("booking.popularTimes.other") : periodLabel(cat, t);

  const scrollRef = useRef<ScrollViewInstance>(null);
  const [scrollPos, setScrollPos] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);
  const [containerWidth, setContainerWidth] = useState(0);

  const slotsInView = useMemo(() => {
    if (!slots?.length || !selectedDate || !timezone) return slots ?? [];
    const { dateStr: todayStr, hours, minutes } = getNowInTimezone(timezone);
    if (selectedDate !== todayStr) return slots;
    const nowMins = hours * 60 + minutes;
    const serviceStart = slots[0].time;
    return slots.filter((s) => bookingSlotToServiceDayMinutes(s.time, serviceStart) >= nowMins - 5);
  }, [slots, selectedDate, timezone]);

  const filteredSlots = useMemo(() => {
    if (activeCategory === OTHER_TAB) return [];
    return slotsInView.filter((s) => s.isAvailable && s.category === activeCategory);
  }, [slotsInView, activeCategory]);

  const isCategoryDisabled = (cat: string): boolean => {
    if (cat === OTHER_TAB) return false;
    if (!selectedDate || !timezone) return false;
    const { dateStr: todayStr } = getNowInTimezone(timezone);
    if (selectedDate !== todayStr) return false;
    return !slotsInView.some((s) => s.category === cat);
  };

  useEffect(() => {
    if (!slotsInView.some((s) => s.isAvailable)) return;

    if (!userSelectedTabRef.current && selectedTime) {
      const matchingSlot = slotsInView.find((s) => s.isAvailable && s.time === selectedTime);
      if (matchingSlot) {
        const targetCategory = categories.includes(matchingSlot.category)
          ? matchingSlot.category
          : OTHER_TAB;
        if (targetCategory !== activeCategory) {
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setActiveCategory(targetCategory);
        }
        return;
      }
    }

    if (activeCategory === OTHER_TAB) return;

    const hasAvailable = (cat: string) =>
      slotsInView.some((s) => s.isAvailable && s.category === cat);
    if (!hasAvailable(activeCategory)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setActiveCategory(names.find(hasAvailable) ?? OTHER_TAB);
    }
    // `categories` and `names` are rebuilt every render; the slots change whenever they do.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotsInView, activeCategory, selectedTime]);

  /* istanbul ignore next */
  useEffect(() => {
    if (Platform.OS !== "web") return;

    const node = scrollRef.current?.getScrollableNode?.() as HTMLElement | undefined;
    if (!node) return;

    const handleWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) < Math.abs(e.deltaY)) {
        node.scrollLeft += e.deltaY;
        e.preventDefault();
        setScrollPos(node.scrollLeft);
      }
    };

    let isDown = false;
    let startX: number;
    let scrollLeft: number;

    const onMouseDown = (e: MouseEvent) => {
      isDown = true;
      startX = e.pageX - node.offsetLeft;
      scrollLeft = node.scrollLeft;
      node.classList.add("grabbing");
    };
    const onMouseLeave = () => {
      isDown = false;
      node.classList.remove("grabbing");
    };
    const onMouseUp = () => {
      isDown = false;
      node.classList.remove("grabbing");
    };
    const onMouseMove = (e: MouseEvent) => {
      if (!isDown) return;
      e.preventDefault();
      const x = e.pageX - node.offsetLeft;
      const walk = (x - startX) * 2;
      node.scrollLeft = scrollLeft - walk;
      setScrollPos(node.scrollLeft);
    };

    node.classList.add("grab-scroll");
    node.addEventListener("wheel", handleWheel, { passive: false });
    node.addEventListener("mousedown", onMouseDown);
    node.addEventListener("mouseleave", onMouseLeave);
    node.addEventListener("mouseup", onMouseUp);
    node.addEventListener("mousemove", onMouseMove);

    return () => {
      node.removeEventListener("wheel", handleWheel);
      node.removeEventListener("mousedown", onMouseDown);
      node.removeEventListener("mouseleave", onMouseLeave);
      node.removeEventListener("mouseup", onMouseUp);
      node.removeEventListener("mousemove", onMouseMove);
      node.classList.remove("grab-scroll", "grabbing");
    };
  }, [activeCategory]);

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    setScrollPos(event.nativeEvent.contentOffset.x);
  };

  const scrollBy = (offset: number) => {
    scrollRef.current?.scrollTo({ x: scrollPos + offset, animated: true });
  };

  const showLeftArrow = !wrap && scrollPos > 15;
  const showRightArrow =
    !wrap && contentWidth > containerWidth && scrollPos < contentWidth - containerWidth - 15;

  const categoryTabs = categories.map((cat) => {
    const isActive = activeCategory === cat;
    const disabled = isCategoryDisabled(cat);
    return (
      <Pressable
        key={cat}
        onPress={() => {
          if (!disabled) {
            userSelectedTabRef.current = true;
            haptics.selection();
            setActiveCategory(cat);
          }
        }}
        disabled={disabled}
        hitSlop={{ top: 6, bottom: 6, left: 0, right: 0 }}
        accessibilityRole="tab"
        accessibilityLabel={categoryLabel(cat)}
        accessibilityState={{ selected: isActive, disabled }}
        style={[
          styles.tab,
          { borderColor: colors.border },
          isActive && { backgroundColor: PRIMARY, borderColor: PRIMARY },
          disabled && styles.tabDisabled,
        ]}
      >
        <ThemedText
          style={[
            styles.tabText,
            isActive && { color: "#fff" },
            disabled && styles.tabTextDisabled,
          ]}
        >
          {categoryLabel(cat)}
        </ThemedText>
      </Pressable>
    );
  });

  const serviceStartMins = slots?.[0]?.time ? parseTimeMinutes(slots[0].time) : NaN;

  if (activeCategory === OTHER_TAB) {
    return (
      <View style={styles.container}>
        <View style={styles.tabs} accessibilityRole="tablist">
          {categoryTabs}
        </View>
        <View style={styles.otherPicker}>
          <TimePicker
            selectedTime={selectedTime}
            onSelect={onSelectTime}
            minTime={minTime}
            maxTime={maxTime}
            windows={periods.length > 0 ? bookingTimeWindows(periods) : undefined}
            intervalMinutes={intervalMinutes}
            hideBeforeMinutes={hideBeforeMinutes}
          />
        </View>
      </View>
    );
  }

  const slotChips =
    filteredSlots.length === 0 ? (
      <ThemedText style={styles.emptyText} role="status" accessibilityLiveRegion="polite">
        {t("booking.popularTimes.empty")}
      </ThemedText>
    ) : (
      filteredSlots.map((slot) => {
        const isSelected = selectedTime === slot.time;
        const isAfterMidnight =
          !Number.isNaN(serviceStartMins) && parseTimeMinutes(slot.time) < serviceStartMins;
        const chip = (
          <Pressable
            key={wrap ? undefined : slot.time}
            onPress={() => {
              haptics.selection();
              onSelectTime(slot.time);
            }}
            accessibilityRole="radio"
            accessibilityLabel={slot.time}
            accessibilityState={{ checked: isSelected, selected: isSelected }}
            style={[
              styles.slotChip,
              wrap && styles.wrappedSlotChip,
              { borderColor: colors.border, backgroundColor: colors.input },
              isSelected && {
                backgroundColor: PRIMARY,
                borderColor: PRIMARY,
              },
            ]}
          >
            {isAfterMidnight && (
              <Icon name="moon-outline" size="xs" color={isSelected ? "#fff" : colors.muted} />
            )}
            <ThemedText
              numberOfLines={1}
              style={[styles.slotText, isSelected && { color: "#fff" }]}
            >
              {slot.time}
            </ThemedText>
          </Pressable>
        );
        return wrap ? (
          <View key={slot.time} style={styles.wrappedSlotCell}>
            {chip}
          </View>
        ) : (
          chip
        );
      })
    );

  if (wrap) {
    return (
      <View style={styles.container}>
        <View style={styles.tabs} accessibilityRole="tablist">
          {categoryTabs}
        </View>
        {filteredSlots.length === 0 ? (
          slotChips
        ) : (
          <View
            style={styles.wrappedSlots}
            role="radiogroup"
            accessibilityLabel={t("booking.popularTimes.availableTimesA11y")}
          >
            {slotChips}
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.tabs} accessibilityRole="tablist">
        {categoryTabs}
      </View>

      <View
        role="radiogroup"
        accessibilityLabel={t("booking.popularTimes.availableTimesA11y")}
        style={styles.scrollWrapper}
        onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
      >
        <ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.slotsScroll}
          contentContainerStyle={styles.slotsContainer}
          onScroll={handleScroll}
          scrollEventThrottle={16}
          onContentSizeChange={(w) => setContentWidth(w)}
        >
          {slotChips}
        </ScrollView>

        {showLeftArrow && (
          <View
            pointerEvents="box-none"
            style={[
              styles.scrollIndicator,
              styles.leftIndicator,
              { backgroundColor: colors.page + "99" },
            ]}
          >
            <IconButton
              testID="scroll-left-arrow"
              name="chevron-back"
              accessibilityLabel={t("booking.popularTimes.earlierA11y")}
              onPress={() => scrollBy(-180)}
              color={PRIMARY}
              size="md"
              style={[styles.arrowCircle, { backgroundColor: colors.card, borderColor: PRIMARY }]}
            />
          </View>
        )}

        {showRightArrow && (
          <View
            pointerEvents="box-none"
            style={[
              styles.scrollIndicator,
              styles.rightIndicator,
              { backgroundColor: colors.page + "99" },
            ]}
          >
            <IconButton
              testID="scroll-right-arrow"
              name="chevron-forward"
              accessibilityLabel={t("booking.popularTimes.laterA11y")}
              onPress={() => scrollBy(180)}
              color={PRIMARY}
              size="md"
              style={[styles.arrowCircle, { backgroundColor: colors.card, borderColor: PRIMARY }]}
            />
          </View>
        )}
      </View>
    </View>
  );
}
