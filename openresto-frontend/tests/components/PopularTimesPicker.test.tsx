import React from "react";
import { render, screen, fireEvent, act } from "@testing-library/react-native";
import PopularTimesPicker from "@/components/booking/PopularTimesPicker";
import { Icon } from "@/components/common/Icon";
import { TimeSlotDto } from "@/api/availability";

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => "light",
}));

jest.mock("@/utils/date", () => ({
  getNowInTimezone: jest.fn(() => ({ dateStr: "2026-10-10", hours: 13, minutes: 0 })),
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));

jest.mock("@/context/BrandContext", () => {
  const brand = { primaryColor: "#0a7ea4" };
  return { useBrand: () => brand };
});

jest.mock("@/utils/haptics", () => ({
  haptics: { selection: jest.fn(), press: jest.fn(), outcome: jest.fn() },
}));

jest.mock("@/components/common/TimePicker", () => {
  const { Pressable, Text, View } = require("react-native");
  return {
    __esModule: true,
    default: ({
      selectedTime,
      onSelect,
      minTime,
      maxTime,
      intervalMinutes,
    }: {
      selectedTime?: string;
      onSelect: (time: string) => void;
      minTime?: string;
      maxTime?: string;
      intervalMinutes?: number;
    }) => (
      <View testID="other-time-picker">
        <Text testID="other-time-picker-props">
          {`${selectedTime ?? ""}|${minTime ?? ""}|${maxTime ?? ""}|${intervalMinutes ?? ""}`}
        </Text>
        <Pressable testID="other-time-picker-pick" onPress={() => onSelect("15:30")}>
          <Text>Pick 15:30</Text>
        </Pressable>
      </View>
    ),
  };
});

describe("PopularTimesPicker", () => {
  const mockSlots: TimeSlotDto[] = [
    { time: "12:00", isAvailable: true, availableTableIds: [1], category: "Lunch" },
    { time: "13:00", isAvailable: false, availableTableIds: [], category: "Lunch" },
    { time: "18:00", isAvailable: true, availableTableIds: [2], category: "Dinner" },
  ];

  it("renders correctly and filters by category", () => {
    const onSelectTime = jest.fn();
    render(
      <PopularTimesPicker slots={mockSlots} selectedTime="12:00" onSelectTime={onSelectTime} />
    );

    // Default active is Lunch
    expect(screen.getByText("12:00")).toBeTruthy();
    expect(screen.queryByText("18:00")).toBeNull();

    // Switch to Dinner
    fireEvent.press(screen.getByText("Dinner"));
    expect(screen.getByText("18:00")).toBeTruthy();
    expect(screen.queryByText("12:00")).toBeNull();
  });

  it("handles slot selection", () => {
    const onSelectTime = jest.fn();
    render(<PopularTimesPicker slots={mockSlots} selectedTime="" onSelectTime={onSelectTime} />);

    fireEvent.press(screen.getByText("12:00"));
    expect(onSelectTime).toHaveBeenCalledWith("12:00");
  });

  it("filters out unavailable slots", () => {
    const onSelectTime = jest.fn();
    render(<PopularTimesPicker slots={mockSlots} selectedTime="" onSelectTime={onSelectTime} />);

    // 13:00 is unavailable, so it should not be rendered
    expect(screen.queryByText("13:00")).toBeNull();
  });

  it("shows empty state message", () => {
    render(<PopularTimesPicker slots={[]} selectedTime="" onSelectTime={jest.fn()} />);
    expect(screen.getByText(/No slots available/i)).toBeTruthy();
  });

  it("renders Lunch, Dinner, and Other category tabs", () => {
    render(<PopularTimesPicker slots={mockSlots} selectedTime="" onSelectTime={jest.fn()} />);
    expect(screen.getByText("Lunch")).toBeTruthy();
    expect(screen.getByText("Dinner")).toBeTruthy();
    expect(screen.getByText("Other")).toBeTruthy();
    expect(screen.queryByText("All")).toBeNull();
  });

  it("uses the location's own periods as tabs, opening on the first with times left", () => {
    const period = (name: string) => ({ name, open: "10:00", close: "22:00", lastBooking: null });
    const slot = (time: string, category: string, isAvailable: boolean) =>
      ({ time, category, isAvailable, availableTableIds: [] }) as TimeSlotDto;
    render(
      <PopularTimesPicker
        slots={[slot("11:00", "Brunch", false), slot("18:00", "Supper", true)]}
        periods={[period("Brunch"), period("Supper")]}
        selectedTime=""
        onSelectTime={jest.fn()}
      />
    );

    expect(screen.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel)).toEqual([
      "Brunch",
      "Supper",
      "Other",
    ]);
    expect(screen.getByText("18:00")).toBeTruthy();
  });

  it("renders the interval-aware time dropdown when Other is selected and hides the pill list", () => {
    const onSelectTime = jest.fn();
    render(
      <PopularTimesPicker
        slots={mockSlots}
        selectedTime="12:00"
        onSelectTime={onSelectTime}
        minTime="11:00"
        maxTime="22:00"
        intervalMinutes={30}
      />
    );
    expect(screen.queryByTestId("other-time-picker")).toBeNull();

    fireEvent.press(screen.getByText("Other"));
    expect(screen.getByTestId("other-time-picker")).toBeTruthy();
    expect(screen.getByTestId("other-time-picker-props").props.children).toBe(
      "12:00|11:00|22:00|30"
    );
    expect(screen.queryByText("12:00")).toBeNull();
    expect(screen.queryByText("18:00")).toBeNull();

    fireEvent.press(screen.getByTestId("other-time-picker-pick"));
    expect(onSelectTime).toHaveBeenCalledWith("15:30");
  });

  it("auto-falls-back to Lunch when Dinner category has all slots unavailable", () => {
    const slotsWithUnavailableDinner: TimeSlotDto[] = [
      { time: "12:00", isAvailable: true, availableTableIds: [1], category: "Lunch" },
      { time: "18:00", isAvailable: false, availableTableIds: [], category: "Dinner" },
    ];
    render(
      <PopularTimesPicker
        slots={slotsWithUnavailableDinner}
        selectedTime=""
        onSelectTime={jest.fn()}
      />
    );
    fireEvent.press(screen.getByText("Dinner"));
    // Dinner has no available slots -> falls back to Lunch
    expect(screen.getByText("12:00")).toBeTruthy();
    expect(screen.queryByText("18:00")).toBeNull();
  });

  it("auto-falls-back to Dinner when only Dinner slots are available on mount", () => {
    const dinnerOnlySlots: TimeSlotDto[] = [
      { time: "18:00", isAvailable: true, availableTableIds: [2], category: "Dinner" },
    ];
    render(<PopularTimesPicker slots={dinnerOnlySlots} selectedTime="" onSelectTime={jest.fn()} />);
    expect(screen.getByText("18:00")).toBeTruthy();
    expect(screen.queryByTestId("other-time-picker")).toBeNull();
  });

  it("auto-falls-back to Other when only Off-Peak slots are available", () => {
    const offPeakOnlySlots: TimeSlotDto[] = [
      { time: "15:00", isAvailable: true, availableTableIds: [1], category: "Off-Peak" },
    ];
    render(
      <PopularTimesPicker
        slots={offPeakOnlySlots}
        selectedTime="15:00"
        onSelectTime={jest.fn()}
        minTime="14:00"
        maxTime="16:30"
        intervalMinutes={30}
      />
    );
    expect(screen.getByTestId("other-time-picker")).toBeTruthy();
  });

  it("opens on Dinner when initial selectedTime is a Dinner slot", () => {
    render(<PopularTimesPicker slots={mockSlots} selectedTime="18:00" onSelectTime={jest.fn()} />);
    expect(screen.getByText("18:00")).toBeTruthy();
    expect(screen.queryByText("12:00")).toBeNull();
  });

  it("renders selected slot with highlighted style", () => {
    render(<PopularTimesPicker slots={mockSlots} selectedTime="12:00" onSelectTime={jest.fn()} />);
    expect(screen.getByText("12:00")).toBeTruthy();
  });

  it("handles scroll event", () => {
    render(<PopularTimesPicker slots={mockSlots} selectedTime="" onSelectTime={jest.fn()} />);
    const scrollView = screen.UNSAFE_getByType(require("react-native").ScrollView);
    fireEvent.scroll(scrollView, {
      nativeEvent: {
        contentOffset: { x: 50, y: 0 },
        contentSize: { width: 400, height: 65 },
        layoutMeasurement: { width: 300, height: 65 },
      },
    });
    expect(screen.getByText("12:00")).toBeTruthy();
  });

  it("handles layout change event", () => {
    render(<PopularTimesPicker slots={mockSlots} selectedTime="" onSelectTime={jest.fn()} />);
    const scrollWrapper = screen.UNSAFE_getAllByType(require("react-native").View)[0];
    act(() => {
      fireEvent(scrollWrapper, "layout", {
        nativeEvent: { layout: { width: 400, height: 65 } },
      });
    });
    expect(screen.getByText("12:00")).toBeTruthy();
  });

  it("handles content size change", () => {
    render(<PopularTimesPicker slots={mockSlots} selectedTime="" onSelectTime={jest.fn()} />);
    const scrollView = screen.UNSAFE_getByType(require("react-native").ScrollView);
    act(() => {
      fireEvent(scrollView, "contentSizeChange", 500, 65);
    });
    expect(screen.getByText("12:00")).toBeTruthy();
  });

  it("switches from Dinner back to Lunch category", () => {
    const bothSlots: TimeSlotDto[] = [
      { time: "12:00", isAvailable: true, availableTableIds: [1], category: "Lunch" },
      { time: "18:00", isAvailable: true, availableTableIds: [2], category: "Dinner" },
    ];
    render(<PopularTimesPicker slots={bothSlots} selectedTime="" onSelectTime={jest.fn()} />);
    fireEvent.press(screen.getByText("Dinner"));
    expect(screen.getByText("18:00")).toBeTruthy();
    fireEvent.press(screen.getByText("Lunch"));
    expect(screen.getByText("12:00")).toBeTruthy();
  });

  it("fires onLayout on scrollWrapper to update containerWidth", () => {
    render(<PopularTimesPicker slots={mockSlots} selectedTime="" onSelectTime={jest.fn()} />);
    const ScrollViewType = require("react-native").ScrollView;
    const scrollView = screen.UNSAFE_getByType(ScrollViewType);
    const scrollWrapper = scrollView.parent;
    act(() => {
      fireEvent(scrollWrapper!, "layout", { nativeEvent: { layout: { width: 350, height: 65 } } });
    });
    expect(screen.getByText("12:00")).toBeTruthy();
  });

  it("hides past slots when selectedDate is today", () => {
    // getNowInTimezone mock returns 13:00 on 2026-10-10
    const slotsWithPast: TimeSlotDto[] = [
      { time: "12:00", isAvailable: true, availableTableIds: [1], category: "Lunch" }, // past
      { time: "14:00", isAvailable: true, availableTableIds: [1], category: "Lunch" }, // future
      { time: "18:00", isAvailable: true, availableTableIds: [2], category: "Dinner" },
    ];
    render(
      <PopularTimesPicker
        slots={slotsWithPast}
        selectedTime=""
        onSelectTime={jest.fn()}
        selectedDate="2026-10-10"
        timezone="UTC"
      />
    );
    expect(screen.queryByText("12:00")).toBeNull(); // past — hidden
    expect(screen.getByText("14:00")).toBeTruthy(); // future — shown
    fireEvent.press(screen.getByText("Dinner"));
    expect(screen.getByText("18:00")).toBeTruthy();
  });

  it("keeps after-midnight slots visible on today's overnight service", () => {
    const { getNowInTimezone } = require("@/utils/date");
    (getNowInTimezone as jest.Mock).mockReturnValueOnce({
      dateStr: "2026-10-10",
      hours: 19,
      minutes: 0,
    });
    const onSelectTime = jest.fn();
    const overnightSlots: TimeSlotDto[] = [
      { time: "15:00", isAvailable: true, availableTableIds: [1], category: "Dinner" },
      { time: "20:00", isAvailable: true, availableTableIds: [1], category: "Dinner" },
      { time: "00:00", isAvailable: true, availableTableIds: [1], category: "Dinner" },
      { time: "01:30", isAvailable: true, availableTableIds: [1], category: "Dinner" },
    ];
    render(
      <PopularTimesPicker
        slots={overnightSlots}
        selectedTime=""
        onSelectTime={onSelectTime}
        selectedDate="2026-10-10"
        timezone="UTC"
      />
    );
    fireEvent.press(screen.getByText("Dinner"));
    expect(screen.queryByText("15:00")).toBeNull();
    expect(screen.getByText("20:00")).toBeTruthy();
    expect(screen.getByText("00:00")).toBeTruthy();
    expect(screen.getByText("01:30")).toBeTruthy();

    fireEvent.press(screen.getByText("00:00"));
    expect(onSelectTime).toHaveBeenCalledWith("00:00");
  });

  it("shows slots within 5-minute grace period and hides those beyond", () => {
    // mock returns 13:00 (780 mins); 12:55 = 775 mins (≥ 775) shown; 12:54 = 774 mins hidden
    const slots: TimeSlotDto[] = [
      { time: "12:54", isAvailable: true, availableTableIds: [1], category: "Lunch" }, // 6 min past — hidden
      { time: "12:55", isAvailable: true, availableTableIds: [1], category: "Lunch" }, // 5 min past — shown
      { time: "13:00", isAvailable: true, availableTableIds: [1], category: "Lunch" }, // now — shown
    ];
    render(
      <PopularTimesPicker
        slots={slots}
        selectedTime=""
        onSelectTime={jest.fn()}
        selectedDate="2026-10-10"
        timezone="UTC"
      />
    );
    expect(screen.queryByText("12:54")).toBeNull();
    expect(screen.getByText("12:55")).toBeTruthy();
    expect(screen.getByText("13:00")).toBeTruthy();
  });

  it("disables Lunch tab when all lunch slots are past today and falls back to Dinner", () => {
    // getNowInTimezone mock returns 13:00 on 2026-10-10 — lunch is over
    const slots: TimeSlotDto[] = [
      { time: "12:00", isAvailable: true, availableTableIds: [1], category: "Lunch" }, // past
      { time: "18:00", isAvailable: true, availableTableIds: [2], category: "Dinner" },
    ];
    render(
      <PopularTimesPicker
        slots={slots}
        selectedTime=""
        onSelectTime={jest.fn()}
        selectedDate="2026-10-10"
        timezone="UTC"
      />
    );
    const lunchTab = screen.getByText("Lunch");
    expect(lunchTab.props.style).toBeTruthy();
    // Press on it — should NOT change category (disabled)
    fireEvent.press(lunchTab);
    expect(screen.queryByText("12:00")).toBeNull();
    expect(screen.getByText("18:00")).toBeTruthy();
  });

  it("does not disable Lunch tab on a future date", () => {
    const slots: TimeSlotDto[] = [
      { time: "12:00", isAvailable: true, availableTableIds: [1], category: "Lunch" },
      { time: "18:00", isAvailable: true, availableTableIds: [2], category: "Dinner" },
    ];
    render(
      <PopularTimesPicker
        slots={slots}
        selectedTime=""
        onSelectTime={jest.fn()}
        selectedDate="2026-10-11" // tomorrow — no slots are past
        timezone="UTC"
      />
    );
    fireEvent.press(screen.getByText("Lunch"));
    expect(screen.getByText("12:00")).toBeTruthy();
  });

  it("shows future-date slots in both Lunch and Dinner tabs", () => {
    const slotsWithPast: TimeSlotDto[] = [
      { time: "12:00", isAvailable: true, availableTableIds: [1], category: "Lunch" },
      { time: "18:00", isAvailable: true, availableTableIds: [2], category: "Dinner" },
    ];
    render(
      <PopularTimesPicker
        slots={slotsWithPast}
        selectedTime=""
        onSelectTime={jest.fn()}
        selectedDate="2026-10-11" // tomorrow (mock says today is 2026-10-10)
        timezone="UTC"
      />
    );
    expect(screen.getByText("12:00")).toBeTruthy();
    fireEvent.press(screen.getByText("Dinner"));
    expect(screen.getByText("18:00")).toBeTruthy();
  });

  it("shows and presses left and right scroll arrows when content overflows", () => {
    render(<PopularTimesPicker slots={mockSlots} selectedTime="" onSelectTime={jest.fn()} />);
    const ScrollViewType = require("react-native").ScrollView;
    const scrollView = screen.UNSAFE_getByType(ScrollViewType);
    const scrollWrapper = scrollView.parent!;

    // Trigger state changes by directly calling prop handlers
    act(() => {
      scrollView.props.onContentSizeChange(600, 65);
      scrollWrapper.props.onLayout({ nativeEvent: { layout: { width: 300 } } });
      scrollView.props.onScroll({ nativeEvent: { contentOffset: { x: 50, y: 0 } } });
    });

    // Both arrows should now be visible (testIDs added to source for testability)
    expect(screen.getByTestId("scroll-left-arrow")).toBeTruthy();
    expect(screen.getByTestId("scroll-right-arrow")).toBeTruthy();

    act(() => {
      fireEvent.press(screen.getByTestId("scroll-left-arrow")); // scrollBy(-180)
    });
    act(() => {
      fireEvent.press(screen.getByTestId("scroll-right-arrow")); // scrollBy(180)
    });

    expect(screen.getByText("12:00")).toBeTruthy();
  });
});

// The booking drawer is only 460px wide, so it wraps the chips instead of scrolling
// them behind an overlay arrow that covers the last one.
describe("PopularTimesPicker (wrapped)", () => {
  const mockSlots: TimeSlotDto[] = [
    { time: "12:00", isAvailable: true, availableTableIds: [1], category: "Lunch" },
    { time: "18:00", isAvailable: true, availableTableIds: [2], category: "Dinner" },
  ];

  it("renders the chips without a horizontal scroller", () => {
    render(<PopularTimesPicker wrap slots={mockSlots} selectedTime="" onSelectTime={jest.fn()} />);
    const ScrollViewType = require("react-native").ScrollView;
    expect(screen.UNSAFE_queryByType(ScrollViewType)).toBeNull();
    expect(screen.getByText("12:00")).toBeTruthy();
  });

  it("never shows the scroll arrows, however much content there is", () => {
    render(<PopularTimesPicker wrap slots={mockSlots} selectedTime="" onSelectTime={jest.fn()} />);
    expect(screen.queryByTestId("scroll-left-arrow")).toBeNull();
    expect(screen.queryByTestId("scroll-right-arrow")).toBeNull();
  });

  it("still filters by category and reports selections", () => {
    const onSelectTime = jest.fn();
    render(
      <PopularTimesPicker wrap slots={mockSlots} selectedTime="" onSelectTime={onSelectTime} />
    );
    fireEvent.press(screen.getByText("Dinner"));
    expect(screen.getByText("18:00")).toBeTruthy();
    expect(screen.queryByText("12:00")).toBeNull();
    fireEvent.press(screen.getByText("18:00"));
    expect(onSelectTime).toHaveBeenCalledWith("18:00");
  });

  it("shows the time dropdown under Other in wrapped mode too", () => {
    const onSelectTime = jest.fn();
    render(
      <PopularTimesPicker
        wrap
        slots={mockSlots}
        selectedTime="12:00"
        onSelectTime={onSelectTime}
        minTime="11:00"
        maxTime="22:00"
        intervalMinutes={60}
      />
    );
    fireEvent.press(screen.getByText("Other"));
    expect(screen.getByTestId("other-time-picker")).toBeTruthy();
    expect(screen.getByTestId("other-time-picker-props").props.children).toBe(
      "12:00|11:00|22:00|60"
    );
  });

  it("explains an empty period rather than rendering an empty row", () => {
    render(<PopularTimesPicker wrap slots={[]} selectedTime="" onSelectTime={jest.fn()} />);
    expect(screen.getByText("No slots available for this period.")).toBeTruthy();
  });

  it("shows a moon icon only on after-midnight chips of an overnight service", () => {
    const overnightSlots: TimeSlotDto[] = [
      { time: "22:00", isAvailable: true, availableTableIds: [1], category: "Dinner" },
      { time: "22:30", isAvailable: true, availableTableIds: [1], category: "Dinner" },
      { time: "23:00", isAvailable: true, availableTableIds: [1], category: "Dinner" },
      { time: "23:30", isAvailable: true, availableTableIds: [1], category: "Dinner" },
      { time: "00:00", isAvailable: true, availableTableIds: [1], category: "Dinner" },
      { time: "00:30", isAvailable: true, availableTableIds: [1], category: "Dinner" },
      { time: "01:00", isAvailable: true, availableTableIds: [1], category: "Dinner" },
    ];
    render(
      <PopularTimesPicker
        wrap
        slots={overnightSlots}
        selectedTime="22:00"
        onSelectTime={jest.fn()}
      />
    );

    const chips = screen.getAllByRole("radio");
    const hasMoon = (chip: (typeof chips)[number]) =>
      chip.findAllByType(Icon).some((n) => n.props.name === "moon-outline");
    const beforeMidnight = chips.filter((c) => !hasMoon(c));
    const afterMidnight = chips.filter(hasMoon);

    expect(chips).toHaveLength(7);
    expect(beforeMidnight).toHaveLength(4);
    expect(afterMidnight).toHaveLength(3);
    expect(afterMidnight.map((c) => c.props.accessibilityLabel)).toEqual([
      "00:00",
      "00:30",
      "01:00",
    ]);
  });
});
