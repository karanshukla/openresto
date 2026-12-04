/**
 * @jest-environment ./jest-mocks/jsdomEnvironment.js
 */
import React from "react";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";
import BookingForm from "@/components/booking/BookingForm";
import { BookingDockProvider, useBookingDock } from "@/components/booking/BookingDockContext";
import { getNowInTimezone } from "@/utils/date";
import { getRestaurantDate } from "@/utils/restaurantTime";
import { getIsoDayFromDateString } from "@/utils/openingHours";

// WalkInNotice links to the waitlist; the real router can't load under Jest.
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));

// This whole file renders under Platform.OS === "web" at a desktop width, so the
// two-column layout branches (fieldRow/fieldHalf/holdPush styles) get exercised.
// The native (non-web) branches are already covered by
// tests/components/BookingForm.test.tsx, which uses the jest-expo default
// (Platform.OS === "ios").
//
// A phone browser is also Platform.OS === "web", so width — not platform — is
// what decides the column count. useWindowDimensions reads Dimensions.get, so
// patching that is how the responsive-layout tests below shrink the viewport.
let mockViewportWidth = 1024;
jest.mock("react-native", () => {
  const rn = jest.requireActual("react-native");
  rn.Platform.OS = "web";
  const actualGet = rn.Dimensions.get.bind(rn.Dimensions);
  rn.Dimensions.get = (dim: string) =>
    dim === "window" ? { ...actualGet("window"), width: mockViewportWidth } : actualGet(dim);
  return rn;
});

/**
 * The form publishes its submit from an effect, so the footer showing it is always one commit
 * behind the render that decided to dock. Withholding the publish is how a test reaches that
 * in-between state, which on a device is a frame.
 */
let mockPublishReachesTheDock = true;
jest.mock("@/components/booking/BookingDockContext", () => {
  const actual = jest.requireActual("@/components/booking/BookingDockContext");
  return {
    ...actual,
    usePublishBookingDock: (dock: unknown) =>
      actual.usePublishBookingDock(mockPublishReachesTheDock ? dock : null),
  };
});

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => "light",
}));

jest.mock("@/context/BrandContext", () => ({
  useBrand: () => ({ primaryColor: "#0a7ea4", appName: "Open Resto" }),
}));

// Controllable hold status
const mockSetHoldStatus = jest.fn();
let mockHoldStatus = "idle";
let mockHoldParams: Record<string, unknown> = {};

jest.mock("@/components/booking/useTableHold", () => ({
  useTableHold: (params: Record<string, unknown>) => {
    mockHoldParams = params;
    return {
      hold: null,
      holdStatus: mockHoldStatus,
      secondsLeft: 0,
      holdId: null,
      resolvedTableId: null,
      resolvedSectionId: null,
      setHoldStatus: mockSetHoldStatus,
    };
  },
}));

const mockFetchAvailability = jest.fn();
jest.mock("@/api/availability", () => ({
  fetchAvailability: (...args: unknown[]) => mockFetchAvailability(...args),
}));

jest.mock("@/components/booking/HoldStatusBanner", () => ({
  __esModule: true,
  default: () => {
    const { View } = require("react-native");
    return <View testID="hold-banner" />;
  },
}));

jest.mock("@/components/booking/LargePartyNoticeModal", () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock("@/components/booking/PopularTimesPicker", () => ({
  __esModule: true,
  default: ({
    selectedTime,
    minTime,
    maxTime,
    intervalMinutes,
    hideBeforeMinutes,
  }: {
    selectedTime: string;
    minTime?: string;
    maxTime?: string;
    intervalMinutes?: number;
    hideBeforeMinutes?: number;
  }) => {
    const { Text, View } = require("react-native");
    return (
      <View>
        <Text>PopularTimesPicker</Text>
        <Text testID="time-picker">
          {selectedTime}|{minTime}|{maxTime}
        </Text>
        <Text testID="time-picker-interval">{String(intervalMinutes ?? "")}</Text>
        <Text testID="time-picker-hide-before">
          {hideBeforeMinutes === undefined ? "none" : String(hideBeforeMinutes)}
        </Text>
      </View>
    );
  },
}));

jest.mock("@/components/common/Input", () => ({
  __esModule: true,
  default: ({
    placeholder,
    onChangeText,
  }: {
    placeholder?: string;
    onChangeText?: (v: string) => void;
  }) => {
    const { TextInput } = require("react-native");
    return <TextInput placeholder={placeholder} onChangeText={onChangeText} />;
  },
}));

jest.mock("@/components/common/Button", () => ({
  __esModule: true,
  default: ({ children, onPress, disabled }: any) => {
    const { Pressable, Text } = require("react-native");
    return (
      <Pressable onPress={onPress} disabled={disabled} testID="submit-btn">
        <Text>{children}</Text>
      </Pressable>
    );
  },
}));

// DatePicker mock that lets tests trigger a date selection: a closed Saturday,
// a Sunday (to exercise the jsDay===0 -> isoDay 7 mapping), and clearing the
// date entirely (to exercise the "no date selected" fallback branches).
jest.mock("@/components/common/DatePicker", () => ({
  __esModule: true,
  default: ({
    onSelect,
    openDays,
    unavailableDays,
    closedDates,
    openDates,
    unavailableDates,
    maxDaysAhead,
  }: {
    onSelect: (date: string) => void;
    openDays?: number[];
    unavailableDays?: number[];
    closedDates?: string[];
    openDates?: string[];
    unavailableDates?: string[];
    maxDaysAhead?: number;
  }) => {
    const { Pressable, Text, View } = require("react-native");
    return (
      <View>
        <Text testID="date-picker-days">{(openDays ?? []).join(",")}</Text>
        <Text testID="date-picker-unavailable-days">{(unavailableDays ?? []).join(",")}</Text>
        <Text testID="date-picker-closed-dates">{(closedDates ?? []).join(",")}</Text>
        <Text testID="date-picker-open-dates">{(openDates ?? []).join(",")}</Text>
        <Text testID="date-picker-walk-in-dates">{(unavailableDates ?? []).join(",")}</Text>
        <Text testID="date-picker-window">{String(maxDaysAhead)}</Text>
        <Pressable testID="date-picker-next-tue" onPress={() => onSelect("2026-06-30")}>
          <Text>Pick next Tuesday</Text>
        </Pressable>
        <Pressable testID="date-picker-sat" onPress={() => onSelect("2026-06-20")}>
          <Text>Pick Saturday</Text>
        </Pressable>
        <Pressable testID="date-picker-sun" onPress={() => onSelect("2026-06-21")}>
          <Text>Pick Sunday</Text>
        </Pressable>
        <Pressable testID="date-picker-clear" onPress={() => onSelect("")}>
          <Text>Clear date</Text>
        </Pressable>
      </View>
    );
  },
}));

// Select mock: exposes section selector via testID
jest.mock("@/utils/date", () => ({
  ...jest.requireActual("@/utils/date"),
  getNowInTimezone: jest.fn(() => ({ dateStr: "2026-06-23", hours: 10, minutes: 0 })),
  formatCurrentTimeInTimezone: jest.fn(() => "10:00 AM"),
  isViewerInTimezone: jest.fn(() => false),
}));

jest.mock("@/components/common/Select", () => ({
  __esModule: true,
  default: ({ onSelect, placeholder, selectedValue, options, accessibilityLabel }: any) => {
    const { Pressable, Text } = require("react-native");
    if (accessibilityLabel === "Number of guests") {
      return (
        <Pressable testID="guests-select" onPress={() => onSelect(selectedValue + 1)}>
          <Text>GuestsSelect:{selectedValue}</Text>
        </Pressable>
      );
    }
    if (placeholder === "Select a section") {
      return (
        <Pressable testID="section-select" onPress={() => onSelect(20)}>
          <Text>SectionSelect:{selectedValue}</Text>
        </Pressable>
      );
    }
    if (placeholder === "Select a table") {
      // Pick whichever option isn't already selected, so pressing always
      // fires a real onSelect(<different id>) call.
      const alt =
        options?.find((o: { value: number }) => o.value !== selectedValue) ?? options?.[0];
      return (
        <Pressable testID="table-select" onPress={() => onSelect(alt?.value)}>
          <Text>TableSelect:{selectedValue}</Text>
        </Pressable>
      );
    }
    return <Text testID="select-other">{String(selectedValue ?? placeholder ?? "Select")}</Text>;
  },
}));

const mockRestaurantWeekdays = {
  id: 1,
  name: "Bistro",
  address: "1 Main St",
  openTime: "11:00",
  closeTime: "22:00",
  openDays: "1,2,3,4,5", // Mon–Fri only
  timezone: "UTC",
  sections: [
    {
      id: 10,
      name: "Main",
      restaurantId: 1,
      tables: [{ id: 100, name: "T1", seats: 4, sectionId: 10 }],
    },
    {
      id: 20,
      name: "Patio",
      restaurantId: 1,
      tables: [{ id: 200, name: "T2", seats: 2, sectionId: 20 }],
    },
  ],
};

const mockRestaurantAllDays = {
  ...mockRestaurantWeekdays,
  openDays: "1,2,3,4,5,6,7",
};

// No `openDays` at all -> exercises the "default to every day" fallback.
// (openDays is required on RestaurantDto; cast to model a real-world/older
// payload that omits it, which is exactly what the `restaurant.openDays?.`
// optional chaining in the component defends against.)
const mockRestaurantNoOpenDays = (() => {
  const { openDays: _openDays, ...rest } = mockRestaurantAllDays;
  return rest as unknown as typeof mockRestaurantAllDays;
})();

// No sections -> exercises the sectionId/tablesInSection/timezone fallbacks.
// timezone: "" (rather than omitted) keeps this assignable to RestaurantDto
// while still being falsy, which is what triggers the `|| "UTC"` fallback.
const mockRestaurantEmptySections = {
  id: 2,
  name: "Empty Spot",
  address: "2 Side St",
  openTime: "11:00",
  closeTime: "22:00",
  openDays: "1,2,3,4,5,6,7",
  timezone: "",
  sections: [],
};

// Closing time wraps past midnight -> exercises the "23:45" max-picker-time
// fallback (close <= open).
const mockRestaurantLateNight = {
  ...mockRestaurantAllDays,
  openTime: "18:00",
  closeTime: "02:00",
};

// Open all hours so the mocked "now" (10:00) always falls inside the open
// window -> exercises suggestTime's minute-bucket branches directly, rather
// than its (already istanbul-ignored) "outside open hours" early return.
const mockRestaurantWideOpen = {
  ...mockRestaurantAllDays,
  openTime: "00:00",
  closeTime: "23:59",
};

beforeEach(() => {
  jest.clearAllMocks();
  mockHoldStatus = "idle";
  // Both tables (T1=100 in Main, T2=200 in Patio) are available so switching sections
  // in either direction still surfaces a table dropdown.
  mockFetchAvailability.mockResolvedValue({
    slots: [
      { time: "19:00", isAvailable: true, availableTableIds: [100, 200], category: "Dinner" },
    ],
  });
  // jest.clearAllMocks() clears call history but not a mockReturnValue set by
  // an earlier test — restore the module's default "now" here so tests don't
  // leak their overrides into one another.
  (getNowInTimezone as jest.Mock).mockReturnValue({ dateStr: "2026-06-23", hours: 10, minutes: 0 });
});

describe("BookingForm", () => {
  it("renders the form with Popular Times label", () => {
    render(<BookingForm restaurant={mockRestaurantAllDays} onSubmit={jest.fn()} />);
    expect(screen.getByText("Popular Times")).toBeTruthy();
  });

  it("shows 'closed on this day' when a closed day is selected", async () => {
    render(<BookingForm restaurant={mockRestaurantWeekdays} onSubmit={jest.fn()} />);
    // Wait for the initial availability fetch (today's date, which is open)
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalledTimes(1));
    // Clear so we can assert no extra call for the closed day
    mockFetchAvailability.mockClear();

    // "2026-06-20" is a Saturday — not in openDays "1,2,3,4,5"
    await act(async () => {
      fireEvent.press(screen.getByTestId("date-picker-sat"));
    });
    await waitFor(() => {
      expect(
        screen.getByText("The restaurant is closed on this day. Please select a different date.")
      ).toBeTruthy();
    });
    // fetchAvailability should NOT be called for a closed day
    expect(mockFetchAvailability).not.toHaveBeenCalled();
  });

  it("resets hold status to idle when section is changed while held", async () => {
    mockHoldStatus = "held";
    render(<BookingForm restaurant={mockRestaurantAllDays} onSubmit={jest.fn()} />);
    await waitFor(() => expect(screen.getByTestId("section-select")).toBeTruthy());
    fireEvent.press(screen.getByTestId("section-select"));
    expect(mockSetHoldStatus).toHaveBeenCalledWith("idle");
  });

  it("resets hold status to idle when section is changed while expired", async () => {
    mockHoldStatus = "expired";
    render(<BookingForm restaurant={mockRestaurantAllDays} onSubmit={jest.fn()} />);
    await waitFor(() => expect(screen.getByTestId("section-select")).toBeTruthy());
    fireEvent.press(screen.getByTestId("section-select"));
    expect(mockSetHoldStatus).toHaveBeenCalledWith("idle");
  });

  it("does not reset hold status when section is changed while idle", async () => {
    mockHoldStatus = "idle";
    render(<BookingForm restaurant={mockRestaurantAllDays} onSubmit={jest.fn()} />);
    await waitFor(() => expect(screen.getByTestId("section-select")).toBeTruthy());
    fireEvent.press(screen.getByTestId("section-select"));
    expect(mockSetHoldStatus).not.toHaveBeenCalled();
  });

  it("shows the walk-in notice and skips fetch when a walk-in-only day is selected", async () => {
    // Saturdays (ISO 6) are walk-in only; the restaurant is open every day.
    const restaurant = { ...mockRestaurantAllDays, walkInDays: "6" };
    render(<BookingForm restaurant={restaurant} onSubmit={jest.fn()} />);
    // Initial fetch happens for today's (bookable) date
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalledTimes(1));
    mockFetchAvailability.mockClear();

    // "2026-06-20" is a Saturday
    await act(async () => {
      fireEvent.press(screen.getByTestId("date-picker-sat"));
    });
    await waitFor(() => {
      expect(screen.getByTestId("walk-in-notice")).toBeTruthy();
    });
    expect(screen.getByText("Walk-ins only on this day")).toBeTruthy();
    expect(screen.getByText(/doesn't take online bookings on Saturdays/)).toBeTruthy();
    expect(mockFetchAvailability).not.toHaveBeenCalled();
  });

  it("offers the waitlist on a walk-in day only when that day is today", async () => {
    const today = getRestaurantDate(mockRestaurantAllDays.timezone ?? "UTC");
    const restaurant = {
      ...mockRestaurantAllDays,
      walkInDays: String(getIsoDayFromDateString(today)),
    };
    const onJoinWaitlist = jest.fn();
    const { rerender } = render(
      <BookingForm
        restaurant={restaurant}
        onSubmit={jest.fn()}
        date={today}
        onDateChange={jest.fn()}
        onJoinWaitlist={onJoinWaitlist}
      />
    );

    // Button is mocked in this file, so the waitlist action is found by its label.
    fireEvent.press(await screen.findByText("Join the waitlist"));
    expect(onJoinWaitlist).toHaveBeenCalled();

    const nextWeek = new Date(`${today}T12:00:00`);
    nextWeek.setDate(nextWeek.getDate() + 7);
    rerender(
      <BookingForm
        restaurant={restaurant}
        onSubmit={jest.fn()}
        date={nextWeek.toISOString().slice(0, 10)}
        onDateChange={jest.fn()}
        onJoinWaitlist={onJoinWaitlist}
      />
    );
    await waitFor(() => expect(screen.getByTestId("walk-in-notice")).toBeTruthy());
    expect(screen.queryByText("Join the waitlist")).toBeNull();
  });

  it("keeps walk-in-only days in the date picker, marked unpickable", () => {
    // Dropping them left the picker unable to name the day the diner was already on, and
    // left a walk-in-only location with an empty list. They stay, greyed out and labelled.
    const restaurant = { ...mockRestaurantAllDays, walkInDays: "6,7" };
    render(<BookingForm restaurant={restaurant} onSubmit={jest.fn()} />);
    expect(screen.getByTestId("date-picker-days").props.children).toBe("1,2,3,4,5,6,7");
    expect(screen.getByTestId("date-picker-unavailable-days").props.children).toBe("6,7");
  });

  it("marks every open day unpickable for a walk-in-only location", () => {
    const restaurant = { ...mockRestaurantAllDays, walkInOnly: true };
    render(<BookingForm restaurant={restaurant} onSubmit={jest.fn()} />);
    expect(screen.getByTestId("date-picker-days").props.children).toBe("1,2,3,4,5,6,7");
    expect(screen.getByTestId("date-picker-unavailable-days").props.children).toBe("1,2,3,4,5,6,7");
  });

  it("offers no way to book once a walk-in-only day is selected", async () => {
    const restaurant = { ...mockRestaurantAllDays, walkInDays: "6" };
    render(<BookingForm restaurant={restaurant} onSubmit={jest.fn()} />);
    expect(screen.getByTestId("submit-btn")).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByTestId("date-picker-sat"));
    });

    await waitFor(() => expect(screen.getByTestId("walk-in-notice")).toBeTruthy());
    // Party size and date stay live so the diner can pick their way out of the day;
    // everything that would take a booking is gone.
    expect(screen.getByTestId("guests-select")).toBeTruthy();
    expect(screen.queryByTestId("submit-btn")).toBeNull();
    expect(screen.queryByTestId("time-picker")).toBeNull();
    expect(screen.queryByTestId("hold-banner")).toBeNull();
  });

  it("restores the full form when the diner picks their way off a walk-in day", async () => {
    const restaurant = { ...mockRestaurantAllDays, walkInDays: "6" };
    render(<BookingForm restaurant={restaurant} onSubmit={jest.fn()} />);

    await act(async () => {
      fireEvent.press(screen.getByTestId("date-picker-sat"));
    });
    await waitFor(() => expect(screen.getByTestId("walk-in-notice")).toBeTruthy());
    expect(screen.queryByTestId("submit-btn")).toBeNull();

    // The date control is the way out, so it has to survive the blocked state and work.
    await act(async () => {
      fireEvent.press(screen.getByTestId("date-picker-sun"));
    });

    await waitFor(() => expect(screen.getByTestId("submit-btn")).toBeTruthy());
    expect(screen.queryByTestId("walk-in-notice")).toBeNull();
    expect(screen.getByTestId("time-picker")).toBeTruthy();
  });

  it("offers no way to book once a closed day is selected", async () => {
    render(<BookingForm restaurant={mockRestaurantWeekdays} onSubmit={jest.fn()} />);

    await act(async () => {
      fireEvent.press(screen.getByTestId("date-picker-sun"));
    });

    await waitFor(() =>
      expect(
        screen.getByText("The restaurant is closed on this day. Please select a different date.")
      ).toBeTruthy()
    );
    expect(screen.queryByTestId("submit-btn")).toBeNull();
  });

  it("shows a persistent banner naming the walk-in days regardless of the selected date", () => {
    // Today ("2026-06-23", a Tuesday per the mocked clock) is bookable, but
    // Saturdays are walk-in only — the banner should still be visible.
    const restaurant = { ...mockRestaurantAllDays, walkInDays: "6" };
    render(<BookingForm restaurant={restaurant} onSubmit={jest.fn()} />);
    expect(screen.getByTestId("walk-in-days-banner")).toBeTruthy();
    expect(screen.getByText(/Walk-ins only on Saturdays/)).toBeTruthy();
  });

  it("does not show the walk-in days banner when no walk-in days are configured", () => {
    render(<BookingForm restaurant={mockRestaurantAllDays} onSubmit={jest.fn()} />);
    expect(screen.queryByTestId("walk-in-days-banner")).toBeNull();
  });

  it("falls back to a WalkInNotice with no days label when walk-in-only is set globally (no walkInDays)", async () => {
    const restaurant = { ...mockRestaurantAllDays, walkInOnly: true };
    render(<BookingForm restaurant={restaurant} onSubmit={jest.fn()} />);
    await waitFor(() => {
      expect(screen.getByTestId("walk-in-notice")).toBeTruthy();
    });
  });

  it("renders the 'Any section' auto-assign hint and omits the timezone hint for a restaurant with no sections and no timezone", () => {
    // With no sections to switch to, the form stays in "Any section" mode and shows the
    // auto-assign hint instead of the legacy "No tables available" explicit-table message.
    render(<BookingForm restaurant={mockRestaurantEmptySections} onSubmit={jest.fn()} />);
    expect(screen.getByText(/We'll seat you at the best available table/)).toBeTruthy();
    expect(screen.queryByText(/All times are in/)).toBeNull();
  });

  it("defaults to a 7-day open list when restaurant.openDays is not provided", () => {
    render(<BookingForm restaurant={mockRestaurantNoOpenDays} onSubmit={jest.fn()} />);
    // Today ("2026-06-23") should be treated as open, so PopularTimesPicker
    // renders instead of the closed-day notice.
    expect(screen.getByText("PopularTimesPicker")).toBeTruthy();
    expect(
      screen.queryByText("The restaurant is closed on this day. Please select a different date.")
    ).toBeNull();
  });

  it("maps a Sunday selection to ISO day 7 and flags it closed for a weekdays-only restaurant", async () => {
    render(<BookingForm restaurant={mockRestaurantWeekdays} onSubmit={jest.fn()} />);
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalledTimes(1));
    mockFetchAvailability.mockClear();

    // "2026-06-21" is a Sunday — not in openDays "1,2,3,4,5"
    await act(async () => {
      fireEvent.press(screen.getByTestId("date-picker-sun"));
    });
    await waitFor(() => {
      expect(
        screen.getByText("The restaurant is closed on this day. Please select a different date.")
      ).toBeTruthy();
    });
    expect(mockFetchAvailability).not.toHaveBeenCalled();
  });

  it("treats a cleared date as open with no selected day", async () => {
    render(<BookingForm restaurant={mockRestaurantWeekdays} onSubmit={jest.fn()} />);
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalledTimes(1));
    mockFetchAvailability.mockClear();

    await act(async () => {
      fireEvent.press(screen.getByTestId("date-picker-clear"));
    });
    // With no date selected, isClosedDay/isWalkInDay are both forced false,
    // so PopularTimesPicker renders rather than a closed/walk-in notice.
    await waitFor(() => {
      expect(screen.getByText("PopularTimesPicker")).toBeTruthy();
    });
    expect(
      screen.queryByText("The restaurant is closed on this day. Please select a different date.")
    ).toBeNull();
  });

  it("rolls suggestDate over to the next day once the current time is past the last bookable window", async () => {
    // Restaurant closes at 12:00, so the latest bookable start is 10:45.
    // Mocked "now" of 23:00 is well past that, forcing the addDays fallback.
    const restaurant = { ...mockRestaurantAllDays, openTime: "08:00", closeTime: "12:00" };
    (getNowInTimezone as jest.Mock).mockReturnValue({
      dateStr: "2026-06-23",
      hours: 23,
      minutes: 0,
    });
    render(<BookingForm restaurant={restaurant} onSubmit={jest.fn()} initialTime="10:00" />);
    await waitFor(() => {
      expect(mockFetchAvailability).toHaveBeenCalledWith(restaurant.id, "2026-06-24", 2);
    });
  });

  it.each([
    [5, "10:15"], // minutes < 15
    [20, "10:30"], // 15 <= minutes < 30
    [35, "10:45"], // 30 <= minutes < 45
    [50, "11:00"], // minutes >= 45 -> rolls to the next hour
  ])("suggests %i minutes past the hour as %s", async (minutes, expected) => {
    (getNowInTimezone as jest.Mock).mockReturnValue({
      dateStr: "2026-06-23",
      hours: 10,
      minutes,
    });
    render(<BookingForm restaurant={mockRestaurantWideOpen} onSubmit={jest.fn()} />);
    await waitFor(() => {
      expect(screen.getByTestId("time-picker").props.children[0]).toBe(expected);
    });
  });

  it("does not auto-select a time when no slots are available at all", async () => {
    mockFetchAvailability.mockResolvedValue({
      slots: [{ time: "12:00", isAvailable: false, availableTableIds: [], category: "Lunch" }],
    });
    render(<BookingForm restaurant={mockRestaurantWideOpen} onSubmit={jest.fn()} />);
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());
    // suggestTime(10:00) -> "10:15"; since no slot is available, time is left alone.
    expect(screen.getByTestId("time-picker").props.children[0]).toBe("10:15");
  });

  it("passes the after-midnight close time to the picker when closing wraps past midnight", () => {
    render(<BookingForm restaurant={mockRestaurantLateNight} onSubmit={jest.fn()} />);
    const text = screen.getByTestId("time-picker").props.children.join("");
    expect(text).toContain("|18:00|02:00");
  });

  it("caps an overnight picker at an after-midnight last booking time", () => {
    render(
      <BookingForm
        restaurant={{ ...mockRestaurantLateNight, lastBookingTime: "00:30" }}
        onSubmit={jest.fn()}
      />
    );
    const text = screen.getByTestId("time-picker").props.children.join("");
    expect(text).toContain("|18:00|00:30");
  });

  it("rolls an after-midnight slot onto the next calendar day when holding and submitting", async () => {
    mockHoldStatus = "held";
    mockFetchAvailability.mockResolvedValue({
      slots: [
        { time: "18:00", isAvailable: true, availableTableIds: [100], category: "Dinner" },
        { time: "00:30", isAvailable: true, availableTableIds: [100], category: "Off-Peak" },
      ],
    });
    const onSubmit = jest.fn();
    render(
      <BookingForm restaurant={mockRestaurantLateNight} initialTime="00:30" onSubmit={onSubmit} />
    );

    fireEvent.changeText(screen.getByPlaceholderText("Your full name"), "Late Diner");
    fireEvent.changeText(screen.getByPlaceholderText("your@email.com"), "late@example.com");

    expect(screen.getByTestId("next-day-hint").props.children).toContain("00:30");
    expect(mockHoldParams).toEqual(expect.objectContaining({ date: "2026-06-24", time: "00:30" }));

    await act(async () => {
      fireEvent.press(screen.getByText("Confirm Booking"));
    });

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        date: "2026-06-24",
        time: "00:30",
      })
    );
  });

  it("caps the picker at the day's last booking time", () => {
    render(
      <BookingForm
        restaurant={{ ...mockRestaurantAllDays, lastBookingTime: "20:00" }}
        onSubmit={jest.fn()}
      />
    );
    const text = screen.getByTestId("time-picker").props.children.join("");
    expect(text).toContain("|11:00|20:00");
  });

  it("resets hold status to idle when the table is changed while held", async () => {
    mockHoldStatus = "held";
    render(<BookingForm restaurant={mockRestaurantAllDays} onSubmit={jest.fn()} />);
    // The form defaults to "Any section" (table dropdown hidden); switch to a concrete
    // section to expose the table dropdown.
    await act(async () => {
      fireEvent.press(screen.getByTestId("section-select"));
    });
    await waitFor(() => expect(screen.getByTestId("table-select")).toBeTruthy());
    await act(async () => {
      fireEvent.press(screen.getByTestId("table-select"));
    });
    expect(mockSetHoldStatus).toHaveBeenCalledWith("idle");
  });

  it("resets hold status to idle when the table is changed while expired", async () => {
    mockHoldStatus = "expired";
    render(<BookingForm restaurant={mockRestaurantAllDays} onSubmit={jest.fn()} />);
    await act(async () => {
      fireEvent.press(screen.getByTestId("section-select"));
    });
    await waitFor(() => expect(screen.getByTestId("table-select")).toBeTruthy());
    await act(async () => {
      fireEvent.press(screen.getByTestId("table-select"));
    });
    expect(mockSetHoldStatus).toHaveBeenCalledWith("idle");
  });

  it("does not reset hold status when the table is changed while idle", async () => {
    mockHoldStatus = "idle";
    render(<BookingForm restaurant={mockRestaurantAllDays} onSubmit={jest.fn()} />);
    await act(async () => {
      fireEvent.press(screen.getByTestId("section-select"));
    });
    await waitFor(() => expect(screen.getByTestId("table-select")).toBeTruthy());
    await act(async () => {
      fireEvent.press(screen.getByTestId("table-select"));
    });
    expect(mockSetHoldStatus).not.toHaveBeenCalled();
  });

  // ── "Any section" auto-assign ──────────────────────────────────────────────

  it("defaults to 'Any section' and shows the auto-assign hint instead of the table dropdown", () => {
    render(<BookingForm restaurant={mockRestaurantAllDays} onSubmit={jest.fn()} />);
    // The auto-assign hint replaces the table dropdown.
    expect(screen.getByText(/We'll seat you at the best available table/)).toBeTruthy();
    expect(screen.queryByTestId("table-select")).toBeNull();
  });

  it("reveals the table dropdown when a concrete section is selected", async () => {
    render(<BookingForm restaurant={mockRestaurantAllDays} onSubmit={jest.fn()} />);
    expect(screen.queryByTestId("table-select")).toBeNull();
    // section-select mock fires onSelect(20) -> Patio section.
    await act(async () => {
      fireEvent.press(screen.getByTestId("section-select"));
    });
    await waitFor(() => expect(screen.getByTestId("table-select")).toBeTruthy());
    // Switching out of "Any section" hides the auto-assign hint.
    expect(screen.queryByText(/We'll seat you at the best available table/)).toBeNull();
  });

  it("submits with null tableId/sectionId when 'Any section' is active", async () => {
    mockHoldStatus = "held";
    const onSubmit = jest.fn();
    render(<BookingForm restaurant={mockRestaurantAllDays} onSubmit={onSubmit} />);
    fireEvent.changeText(screen.getByPlaceholderText("Your full name"), "Auto User");
    fireEvent.changeText(screen.getByPlaceholderText("your@email.com"), "auto@test.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Confirm Booking"));
    });
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ tableId: null, sectionId: null })
    );
  });

  it("holds and submits within the chosen section while 'Any table' is kept", async () => {
    mockHoldStatus = "held";
    const onSubmit = jest.fn();
    render(<BookingForm restaurant={mockRestaurantAllDays} onSubmit={onSubmit} />);
    await act(async () => {
      fireEvent.press(screen.getByTestId("section-select"));
    });
    expect(mockHoldParams).toEqual(
      expect.objectContaining({ autoAssign: true, autoAssignSectionId: 20 })
    );
    fireEvent.changeText(screen.getByPlaceholderText("Your full name"), "Patio User");
    fireEvent.changeText(screen.getByPlaceholderText("your@email.com"), "patio@test.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Confirm Booking"));
    });
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ tableId: null, sectionId: 20, tableGroupId: null })
    );
  });

  it("offers no table dropdown in a section when the location picks tables", async () => {
    render(
      <BookingForm
        restaurant={{ ...mockRestaurantAllDays, guestsChooseTable: false }}
        onSubmit={jest.fn()}
      />
    );
    await act(async () => {
      fireEvent.press(screen.getByTestId("section-select"));
    });
    expect(screen.queryByTestId("table-select")).toBeNull();
    expect(screen.getByText("We'll seat you at the best available table.")).toBeTruthy();
    expect(mockHoldParams).toEqual(
      expect.objectContaining({ autoAssign: true, autoAssignSectionId: 20 })
    );
  });

  // ── Max table oversize (#244) ──────────────────────────────────────────────
  // The section-select mock fires onSelect(20) -> Patio, so this variant puts an
  // oversized table in Patio to exercise the frontend oversize filter. With a 2-top
  // party (the default) and a cap of 1 spare seat, a 6-seat table is excluded and the
  // section shows "No tables available" instead of the dropdown.
  const mockRestaurantOversizedPatio = {
    ...mockRestaurantAllDays,
    maxTableOversizeSeats: 1,
    sections: [
      {
        id: 10,
        name: "Main",
        restaurantId: 1,
        tables: [{ id: 100, name: "T1", seats: 2, sectionId: 10 }],
      },
      {
        id: 20,
        name: "Patio",
        restaurantId: 1,
        tables: [{ id: 200, name: "Big", seats: 6, sectionId: 20 }],
      },
    ],
  };

  it("hides oversized tables from the dropdown when maxTableOversizeSeats is set", async () => {
    render(<BookingForm restaurant={mockRestaurantOversizedPatio} onSubmit={jest.fn()} />);
    await act(async () => {
      fireEvent.press(screen.getByTestId("section-select")); // -> Patio (6-seat table)
    });
    // 6 seats - 2 guests = 4 spare > cap of 1 -> excluded -> no eligible tables.
    expect(screen.getByText(/No tables available for 2 guests/)).toBeTruthy();
    expect(screen.queryByTestId("table-select")).toBeNull();
  });

  it("still offers the oversized table when maxTableOversizeSeats is unset", async () => {
    const unrestricted = { ...mockRestaurantOversizedPatio, maxTableOversizeSeats: undefined };
    render(<BookingForm restaurant={unrestricted} onSubmit={jest.fn()} />);
    await act(async () => {
      fireEvent.press(screen.getByTestId("section-select")); // -> Patio (6-seat table)
    });
    // No cap -> the 6-seat table is eligible and the dropdown renders.
    await waitFor(() => expect(screen.getByTestId("table-select")).toBeTruthy());
    expect(screen.queryByText(/No tables available/)).toBeNull();
  });

  // ── Combinable table groups (#274) ────────────────────────────────────────
  //
  // A restaurant whose largest single table is 4 seats but which has a combinable group of 8.
  // A party of 6 is seatable only via the group — the large-party modal must NOT fire.

  const mockRestaurantWithGroup = {
    ...mockRestaurantAllDays,
    sections: [
      {
        id: 10,
        name: "Main",
        restaurantId: 1,
        tables: [
          { id: 100, name: "T1", seats: 4, sectionId: 10 },
          { id: 101, name: "T2", seats: 4, sectionId: 10 },
        ],
      },
    ],
    groups: [
      {
        id: 1,
        name: null,
        combinedSeats: 8,
        members: [
          { id: 100, name: "T1", seats: 4 },
          { id: 101, name: "T2", seats: 4 },
        ],
      },
    ],
  };

  it("does not show the large-party notice when a combinable group can seat the party", async () => {
    // Party of 6 exceeds the largest single table (4) but fits the group (8).
    render(
      <BookingForm restaurant={mockRestaurantWithGroup} onSubmit={jest.fn()} initialSeats={6} />
    );
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());
    // No large-party notice/modal since the group can seat the party.
    expect(screen.queryByText("Large party")).toBeNull();
  });

  it("still shows the large-party notice when even the group cannot seat the party", async () => {
    // Party of 10 exceeds both the largest single table (4) and the group (8).
    render(
      <BookingForm restaurant={mockRestaurantWithGroup} onSubmit={jest.fn()} initialSeats={10} />
    );
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());
    // The large-party notice (and auto-opened modal) both render — assert at least one.
    expect(screen.getAllByText("Large party").length).toBeGreaterThan(0);
  });

  it("offers the group as a dropdown option when availableGroupIds includes it", async () => {
    mockFetchAvailability.mockResolvedValue({
      slots: [
        {
          time: "19:00",
          isAvailable: true,
          availableTableIds: [],
          availableGroupIds: [1],
          category: "Dinner",
        },
      ],
    });
    render(
      <BookingForm restaurant={mockRestaurantWithGroup} onSubmit={jest.fn()} initialSeats={6} />
    );
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());
    // Switch out of "Any section" so the explicit table dropdown is visible.
    await act(async () => {
      fireEvent.press(screen.getByTestId("section-select"));
    });
    // The dropdown renders (a group is selectable) even though no single table is available.
    await waitFor(() => expect(screen.getByTestId("table-select")).toBeTruthy());
    expect(screen.queryByText(/No tables available/)).toBeNull();
  });

  it("does not offer the group when availableGroupIds excludes it", async () => {
    mockFetchAvailability.mockResolvedValue({
      slots: [
        {
          time: "19:00",
          isAvailable: true,
          availableTableIds: [],
          availableGroupIds: [], // group not bookable for this slot
          category: "Dinner",
        },
      ],
    });
    render(
      <BookingForm restaurant={mockRestaurantWithGroup} onSubmit={jest.fn()} initialSeats={6} />
    );
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());
    // Switch out of "Any section" so the explicit table dropdown would be visible if eligible.
    await act(async () => {
      fireEvent.press(screen.getByTestId("section-select"));
    });
    // No standalone tables (empty availableTableIds) and the group excluded → no dropdown.
    expect(screen.getByText(/No tables available for 6 guests/)).toBeTruthy();
  });

  // ── Groups are scoped to the picked section ───────────────────────────────
  //
  // The Select mock always resolves the section field to id 20 ("Patio"), so these two fixtures
  // differ only in which section owns the group's member tables.

  const groupOfEights = [
    {
      id: 1,
      name: null,
      combinedSeats: 8,
      members: [
        { id: 100, name: "T1", seats: 4 },
        { id: 101, name: "T2", seats: 4 },
      ],
    },
  ];

  const mockRestaurantGroupInMain = {
    ...mockRestaurantAllDays,
    sections: [
      {
        id: 10,
        name: "Main",
        restaurantId: 1,
        tables: [
          { id: 100, name: "T1", seats: 4, sectionId: 10 },
          { id: 101, name: "T2", seats: 4, sectionId: 10 },
        ],
      },
      {
        id: 20,
        name: "Patio",
        restaurantId: 1,
        tables: [{ id: 200, name: "P1", seats: 2, sectionId: 20 }],
      },
    ],
    groups: groupOfEights,
  };

  const mockRestaurantGroupInPatio = {
    ...mockRestaurantAllDays,
    sections: [
      {
        id: 10,
        name: "Main",
        restaurantId: 1,
        tables: [{ id: 200, name: "P1", seats: 2, sectionId: 10 }],
      },
      {
        id: 20,
        name: "Patio",
        restaurantId: 1,
        tables: [
          { id: 100, name: "T1", seats: 4, sectionId: 20 },
          { id: 101, name: "T2", seats: 4, sectionId: 20 },
        ],
      },
    ],
    groups: groupOfEights,
  };

  const groupOnlySlot = {
    slots: [
      {
        time: "19:00",
        isAvailable: true,
        availableTableIds: [],
        availableGroupIds: [1],
        category: "Dinner",
      },
    ],
  };

  it("does not offer a group whose tables live in another section", async () => {
    mockFetchAvailability.mockResolvedValue(groupOnlySlot);
    render(
      <BookingForm restaurant={mockRestaurantGroupInMain} onSubmit={jest.fn()} initialSeats={6} />
    );
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());
    // Select "Patio" — the group's tables are both in "Main".
    await act(async () => {
      fireEvent.press(screen.getByTestId("section-select"));
    });
    expect(screen.getByText(/No tables available for 6 guests/)).toBeTruthy();
  });

  it("offers a group whose tables all live in the picked section", async () => {
    mockFetchAvailability.mockResolvedValue(groupOnlySlot);
    render(
      <BookingForm restaurant={mockRestaurantGroupInPatio} onSubmit={jest.fn()} initialSeats={6} />
    );
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());
    // Select "Patio" — this time it owns both of the group's tables.
    await act(async () => {
      fireEvent.press(screen.getByTestId("section-select"));
    });
    await waitFor(() => expect(screen.getByTestId("table-select")).toBeTruthy());
    expect(screen.queryByText(/No tables available/)).toBeNull();
  });

  it("still offers every group under 'Any section'", async () => {
    mockFetchAvailability.mockResolvedValue(groupOnlySlot);
    render(
      <BookingForm restaurant={mockRestaurantGroupInMain} onSubmit={jest.fn()} initialSeats={6} />
    );
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());
    // Auto-assign is the default; the group still counts toward capacity, so no large-party notice.
    expect(screen.queryByText("Large party")).toBeNull();
    expect(screen.getByText(/best available table/)).toBeTruthy();
  });
});

// Platform.OS === "web" covers a phone browser too, so these assert that the
// side-by-side field pairs collapse on width rather than on platform.
describe("BookingForm responsive layout", () => {
  const DESKTOP_WIDTH = 1024;
  const PHONE_WIDTH = 390;

  afterEach(() => {
    mockViewportWidth = DESKTOP_WIDTH;
  });

  function rowFlexDirections() {
    return screen
      .getAllByTestId("booking-field-row")
      .map((row) => StyleSheet.flatten(row.props.style)?.flexDirection);
  }

  it("lays the field pairs out side by side at desktop width", async () => {
    mockViewportWidth = DESKTOP_WIDTH;
    render(<BookingForm restaurant={mockRestaurantAllDays} onSubmit={jest.fn()} />);
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());

    const directions = rowFlexDirections();
    expect(directions).toHaveLength(3);
    expect(directions.every((d) => d === "row")).toBe(true);
  });

  it("stacks every field pair onto its own row at phone width", async () => {
    mockViewportWidth = PHONE_WIDTH;
    render(<BookingForm restaurant={mockRestaurantAllDays} onSubmit={jest.fn()} />);
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());

    const directions = rowFlexDirections();
    expect(directions).toHaveLength(3);
    // No row lays out horizontally, so Email and Special Requests each get the
    // full width instead of sharing a ~180px column.
    expect(directions.every((d) => d === undefined)).toBe(true);
  });

  it("renders the hold banner exactly once in either layout", async () => {
    mockViewportWidth = PHONE_WIDTH;
    const { unmount } = render(
      <BookingForm restaurant={mockRestaurantAllDays} onSubmit={jest.fn()} />
    );
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());
    expect(screen.getAllByTestId("hold-banner")).toHaveLength(1);
    unmount();

    mockViewportWidth = DESKTOP_WIDTH;
    render(<BookingForm restaurant={mockRestaurantAllDays} onSubmit={jest.fn()} />);
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());
    expect(screen.getAllByTestId("hold-banner")).toHaveLength(1);
  });
});

// The drawer variant of the form: party size and date have already been settled by the
// page-level filter bar, so those pickers are gone and seating moves behind a disclosure.
/** Reports whether the form published a submit, which is the dock's only observable side. */
function DockReadout() {
  const dock = useBookingDock();
  return <Text testID="dock-readout">{dock ? "published" : "empty"}</Text>;
}

describe("BookingForm drawer layout", () => {
  beforeEach(() => {
    mockViewportWidth = 1024;
    mockHoldStatus = "idle";
    mockFetchAvailability.mockResolvedValue({ slots: [] });
  });

  function renderDrawer(overrides: Record<string, unknown> = {}) {
    return render(
      <BookingForm
        layout="drawer"
        restaurant={mockRestaurantAllDays}
        seats={4}
        date="2026-06-24"
        onSubmit={jest.fn()}
        {...overrides}
      />
    );
  }

  it("keeps party size and date adjustable, seeded from the page bar", async () => {
    renderDrawer();
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());
    expect(screen.getByText("Guests")).toBeTruthy();
    expect(screen.getByText("GuestsSelect:4")).toBeTruthy();
    expect(screen.getByText("Date")).toBeTruthy();
    // The drawer lays fields out in its own single column, never the inline pair rows.
    expect(screen.queryAllByTestId("booking-field-row")).toHaveLength(0);
  });

  it("reports a party-size change back to the caller instead of diverging from it", async () => {
    const onSeatsChange = jest.fn();
    renderDrawer({ onSeatsChange });
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());

    fireEvent.press(screen.getByTestId("guests-select"));

    expect(onSeatsChange).toHaveBeenCalledWith(5);
    // Still showing the caller's number: the page owns it, so the form waits to be told.
    expect(screen.getByText("GuestsSelect:4")).toBeTruthy();
  });

  it("reports a date change back to the caller instead of diverging from it", async () => {
    const onDateChange = jest.fn();
    renderDrawer({ onDateChange });
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());

    fireEvent.press(screen.getByTestId("date-picker-sun"));

    expect(onDateChange).toHaveBeenCalledWith("2026-06-21");
    // The page owns the date, so the form keeps showing the one it was given.
    await waitFor(() =>
      expect(mockFetchAvailability).toHaveBeenLastCalledWith(expect.anything(), "2026-06-24", 4)
    );
  });

  it("fetches availability for the caller's party size and date", async () => {
    renderDrawer();
    await waitFor(() =>
      expect(mockFetchAvailability).toHaveBeenCalledWith(expect.anything(), "2026-06-24", 4)
    );
  });

  it("asks only for name, email and requests up front", async () => {
    renderDrawer();
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());
    expect(screen.getByPlaceholderText("Your full name")).toBeTruthy();
    expect(screen.getByPlaceholderText("your@email.com")).toBeTruthy();
    expect(screen.getByText("Special requests / allergies")).toBeTruthy();
    // Section and table stay behind the disclosure until asked for.
    expect(screen.queryByText("Section")).toBeNull();
    expect(screen.queryByText("Table")).toBeNull();
  });

  it("reveals the section and table controls from the seating disclosure", async () => {
    renderDrawer();
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());

    // The exact-time picker is about time, not seating, so it stays out in the form.
    expect(screen.getByTestId("time-picker")).toBeTruthy();

    fireEvent.press(screen.getByTestId("seating-disclosure-toggle"));
    expect(screen.getByText("Section")).toBeTruthy();
    expect(screen.getByText("Table")).toBeTruthy();

    fireEvent.press(screen.getByTestId("seating-disclosure-toggle"));
    expect(screen.queryByText("Section")).toBeNull();
    // The toggle keeps one stable label and flips its chevron, rather than renaming
    // itself — the row is a section boundary, not a link that changes meaning.
    expect(screen.getByText("Choose a section or table")).toBeTruthy();
  });

  it("labels the seating disclosure for a section only when guests can't choose tables", async () => {
    renderDrawer({ restaurant: { ...mockRestaurantAllDays, guestsChooseTable: false } });
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());

    expect(screen.getByText("Choose a section")).toBeTruthy();
    expect(screen.queryByText("Choose a section or table")).toBeNull();
  });

  it("groups the drawer into labelled sections without a redundant separate time dropdown", async () => {
    renderDrawer({ restaurant: { ...mockRestaurantAllDays, bookingSlotIntervalMinutes: 60 } });
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());

    expect(screen.getByText("Party & date")).toBeTruthy();
    expect(screen.getByText("Your details")).toBeTruthy();

    // The time dropdown now lives inside PopularTimesPicker's "Other" tab rather than as a
    // second always-visible dropdown below the chips (#577).
    expect(screen.queryByText("Exact time")).toBeNull();
    expect(screen.queryAllByText("Time")).toHaveLength(0);
    expect(screen.getByTestId("time-picker-interval").props.children).toBe("60");
  });

  it("shows the same privacy note as the inline form, in full and without a toggle", async () => {
    renderDrawer();
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());
    expect(screen.getByText(/essential cookie/)).toBeTruthy();
    expect(screen.queryByTestId("privacy-note-toggle")).toBeNull();
  });

  it("puts the timezone note under the times it qualifies, not down in the footer", async () => {
    renderDrawer();
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());

    // Tree order: the note has to land inside the Time section, which ends where the
    // "Your details" heading begins.
    const tree = JSON.stringify(screen.toJSON());
    const note = tree.indexOf("All times are in");
    const details = tree.indexOf("Your details");
    expect(note).toBeGreaterThan(-1);
    expect(details).toBeGreaterThan(-1);
    expect(note).toBeLessThan(details);
  });

  it("still shows the hold banner and confirm button exactly once", async () => {
    renderDrawer();
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());
    expect(screen.getAllByTestId("hold-banner")).toHaveLength(1);
    expect(screen.getAllByTestId("submit-btn")).toHaveLength(1);
    expect(screen.getByText("Confirm Booking")).toBeTruthy();
  });

  /**
   * Inside the platform sheet the confirm is docked to the bottom edge, so the form gives its
   * own up rather than leaving a second one in the scroll behind it. The pair is the rule: no
   * dock hosted, or nothing typed yet, and the form keeps it.
   */
  describe("with a dock hosted", () => {
    beforeEach(() => {
      mockPublishReachesTheDock = true;
    });

    const renderDocked = (overrides: Record<string, unknown> = {}) =>
      render(
        <BookingDockProvider>
          <BookingForm
            layout="drawer"
            restaurant={mockRestaurantAllDays}
            seats={4}
            date="2026-06-24"
            onSubmit={jest.fn()}
            {...overrides}
          />
          <DockReadout />
        </BookingDockProvider>
      );

    const fill = () => {
      fireEvent.changeText(screen.getByPlaceholderText("Your full name"), "Frank Reynolds");
      fireEvent.changeText(
        screen.getByPlaceholderText("your@email.com"),
        "frank@paddyspub.example"
      );
    };

    it("keeps its own confirm until a name and email are entered", async () => {
      renderDocked();
      await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());

      expect(screen.getAllByTestId("submit-btn")).toHaveLength(1);
      expect(screen.getByTestId("dock-readout").props.children).toBe("empty");
    });

    it("hands the confirm to the dock once both are in", async () => {
      renderDocked();
      await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());

      fill();

      expect(screen.queryByTestId("submit-btn")).toBeNull();
      expect(screen.getByTestId("dock-readout").props.children).toBe("published");
    });

    // The countdown goes with it, or the sheet would show a hold banner and no way to act on it.
    it("takes the hold banner with it", async () => {
      renderDocked();
      await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());

      fill();

      expect(screen.queryByTestId("hold-banner")).toBeNull();
    });

    /**
     * The dock arrives a commit after the render that decided to dock it, so a form that gave
     * its confirm up on that earlier render leaves a frame with neither — which on a phone is
     * the scroll jumping as the guest finishes typing their email, and jumping back.
     */
    it("keeps its own confirm for as long as the dock is showing none", async () => {
      mockPublishReachesTheDock = false;
      renderDocked();
      await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());

      fill();

      expect(screen.getAllByTestId("submit-btn")).toHaveLength(1);
      expect(screen.getByTestId("dock-readout").props.children).toBe("empty");
    });

    it("takes it back if the email is cleared again", async () => {
      renderDocked();
      await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());
      fill();

      fireEvent.changeText(screen.getByPlaceholderText("your@email.com"), "");

      expect(screen.getAllByTestId("submit-btn")).toHaveLength(1);
      expect(screen.getByTestId("dock-readout").props.children).toBe("empty");
    });
  });

  it("tracks a party size changed on the page bar without remounting", async () => {
    const { rerender } = renderDrawer();
    await waitFor(() =>
      expect(mockFetchAvailability).toHaveBeenCalledWith(expect.anything(), "2026-06-24", 4)
    );
    rerender(
      <BookingForm
        layout="drawer"
        restaurant={mockRestaurantAllDays}
        seats={7}
        date="2026-06-24"
        onSubmit={jest.fn()}
      />
    );
    await waitFor(() =>
      expect(mockFetchAvailability).toHaveBeenCalledWith(expect.anything(), "2026-06-24", 7)
    );
  });
});

// ── Date exceptions (#521) and online booking limits (#522) ─────────────────
// The mocked "now" is Tuesday 2026-06-23; 2026-06-30 is the Tuesday after, an open weekday,
// and 2026-06-20 is a Saturday the weekday-only fixture never opens.

describe("BookingForm date exceptions", () => {
  it("hands the picker the dates that depart from the week", async () => {
    render(
      <BookingForm
        restaurant={{
          ...mockRestaurantWeekdays,
          dateExceptions: [
            { date: "2026-06-30", type: "closed" },
            { date: "2026-06-20", type: "specialHours", open: "12:00", close: "16:00" },
            { date: "2026-07-01", type: "walkInOnly" },
          ],
        }}
        onSubmit={jest.fn()}
      />
    );
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalled());
    expect(screen.getByTestId("date-picker-closed-dates").props.children).toBe("2026-06-30");
    expect(screen.getByTestId("date-picker-open-dates").props.children).toBe("2026-06-20");
    expect(screen.getByTestId("date-picker-walk-in-dates").props.children).toBe("2026-07-01");
  });

  it("treats a closed date on an open weekday as closed and fetches nothing for it", async () => {
    render(
      <BookingForm
        restaurant={{
          ...mockRestaurantWeekdays,
          dateExceptions: [{ date: "2026-06-30", type: "closed" }],
        }}
        onSubmit={jest.fn()}
      />
    );
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalledTimes(1));
    mockFetchAvailability.mockClear();

    await act(async () => {
      fireEvent.press(screen.getByTestId("date-picker-next-tue"));
    });

    expect(
      screen.getByText("The restaurant is closed on this day. Please select a different date.")
    ).toBeTruthy();
    expect(mockFetchAvailability).not.toHaveBeenCalled();
  });

  it("opens a special-hours date on a closed weekday and fetches its times", async () => {
    render(
      <BookingForm
        restaurant={{
          ...mockRestaurantWeekdays,
          dateExceptions: [
            { date: "2026-06-20", type: "specialHours", open: "12:00", close: "16:00" },
          ],
        }}
        onSubmit={jest.fn()}
      />
    );
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalledTimes(1));

    await act(async () => {
      fireEvent.press(screen.getByTestId("date-picker-sat"));
    });

    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalledWith(1, "2026-06-20", 2));
    expect(screen.getByText("PopularTimesPicker")).toBeTruthy();
    // The time picker runs the special hours, not the weekday's.
    expect(screen.getByTestId("time-picker").props.children.join("")).toMatch(/\|12:00\|16:00$/);
  });

  it("shows the walk-in notice on a walk-in-only date and fetches nothing", async () => {
    render(
      <BookingForm
        restaurant={{
          ...mockRestaurantWeekdays,
          dateExceptions: [{ date: "2026-06-30", type: "walkInOnly" }],
        }}
        onSubmit={jest.fn()}
      />
    );
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalledTimes(1));
    mockFetchAvailability.mockClear();

    await act(async () => {
      fireEvent.press(screen.getByTestId("date-picker-next-tue"));
    });

    expect(screen.getByText("Walk-ins only on this day")).toBeTruthy();
    expect(mockFetchAvailability).not.toHaveBeenCalled();
  });
});

describe("BookingForm online booking limits", () => {
  it("hands the picker the location's booking horizon, and a month without one", async () => {
    const { unmount } = render(
      <BookingForm
        restaurant={{ ...mockRestaurantAllDays, maxBookingDaysAhead: 7 }}
        onSubmit={jest.fn()}
      />
    );
    expect(screen.getByTestId("date-picker-window").props.children).toBe("7");
    unmount();

    render(<BookingForm restaurant={mockRestaurantAllDays} onSubmit={jest.fn()} />);
    expect(screen.getByTestId("date-picker-window").props.children).toBe("29");
  });

  it("points a party over the online maximum at the phone instead of showing no times", async () => {
    render(
      <BookingForm
        restaurant={{ ...mockRestaurantAllDays, maxOnlinePartySize: 3 }}
        onSubmit={jest.fn()}
        initialSeats={3}
      />
    );
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("Large party")).toBeNull();
    mockFetchAvailability.mockClear();

    await act(async () => {
      fireEvent.press(screen.getByTestId("guests-select"));
    });

    expect(screen.getAllByText("Large party").length).toBeGreaterThan(0);
    expect(screen.getByText(/We take online bookings for up to 3 guests/)).toBeTruthy();
    expect(mockFetchAvailability).not.toHaveBeenCalled();
  });

  it("names the online cap rather than the tables when both are exceeded", async () => {
    // Tables seat 4; online takes 2. A party of 5 hears about the online cap of 2, not the
    // tables, and the form opens on 2 because a default above the cap is moved inside it.
    render(
      <BookingForm
        restaurant={{ ...mockRestaurantAllDays, maxOnlinePartySize: 2 }}
        onSubmit={jest.fn()}
        initialSeats={5}
      />
    );
    expect(screen.getByText("GuestsSelect:2")).toBeTruthy();
    for (let press = 0; press < 3; press++) {
      await act(async () => {
        fireEvent.press(screen.getByTestId("guests-select"));
      });
    }
    expect(screen.getByText("GuestsSelect:5")).toBeTruthy();
    expect(screen.getByText(/We take online bookings for up to 2 guests/)).toBeTruthy();
    expect(screen.queryByText(/Our largest table seats/)).toBeNull();
  });

  it("opens on the smallest party the location takes online when the default is below it", async () => {
    render(
      <BookingForm
        restaurant={{ ...mockRestaurantAllDays, minOnlinePartySize: 4 }}
        onSubmit={jest.fn()}
      />
    );
    await waitFor(() => expect(mockFetchAvailability).toHaveBeenCalledWith(1, "2026-06-23", 4));
    expect(screen.getByText("GuestsSelect:4")).toBeTruthy();
  });

  it("tells a party under the online minimum to come in, and fetches nothing", async () => {
    render(
      <BookingForm
        restaurant={{ ...mockRestaurantAllDays, minOnlinePartySize: 2 }}
        onSubmit={jest.fn()}
        seats={1}
        onSeatsChange={jest.fn()}
      />
    );
    expect(screen.getByTestId("party-below-min-notice").props.children).toBe(
      "Online bookings are for parties of 2 or more. For a smaller party, just come in or give us a call."
    );
    expect(screen.queryByText("PopularTimesPicker")).toBeNull();
    expect(mockFetchAvailability).not.toHaveBeenCalled();
  });

  it("hides past times in the exact time picker on today's date, but shows all slots on a future date", () => {
    (getNowInTimezone as jest.Mock).mockReturnValue({
      dateStr: "2026-06-23",
      hours: 18,
      minutes: 34,
    });
    const overnightRestaurant = {
      ...mockRestaurantAllDays,
      openTime: "15:00",
      closeTime: "02:00",
    };

    const { rerender } = render(
      <BookingForm
        restaurant={overnightRestaurant}
        onSubmit={jest.fn()}
        date="2026-06-23"
        onDateChange={jest.fn()}
      />
    );
    expect(screen.getByTestId("time-picker-hide-before").props.children).toBe(String(18 * 60 + 34));

    rerender(
      <BookingForm
        restaurant={overnightRestaurant}
        onSubmit={jest.fn()}
        date="2026-06-24"
        onDateChange={jest.fn()}
      />
    );
    expect(screen.getByTestId("time-picker-hide-before").props.children).toBe("none");
  });
});
