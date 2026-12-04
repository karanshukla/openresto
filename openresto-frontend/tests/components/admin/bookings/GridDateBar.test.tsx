import React from "react";
import { render, screen, fireEvent } from "@testing-library/react-native";
import { GridDateBar } from "@/components/admin/bookings/GridDateBar";
import { ADMIN_MAX_DAYS_AHEAD } from "@/utils/datePickerWindow";
import { isoDate } from "@/utils/formatters";

jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));

jest.mock("@/context/BrandContext", () => ({
  useBrand: () => ({ primaryColor: "#0a7ea4", appName: "Open Resto" }),
}));

jest.mock("@/components/common/DatePicker", () => {
  const { View, Text, Pressable } = require("react-native");
  return {
    __esModule: true,
    default: ({
      selectedDate,
      onSelect,
      allowPast,
      maxDaysAhead,
    }: {
      selectedDate?: string;
      onSelect: (date: string) => void;
      allowPast?: boolean;
      maxDaysAhead?: number;
    }) => (
      <View>
        <Text testID="grid-date-value">{selectedDate}</Text>
        <Text testID="grid-date-allowpast">{String(Boolean(allowPast))}</Text>
        <Text testID="grid-date-maxdays">{String(maxDaysAhead ?? "")}</Text>
        <Pressable testID="grid-date-pick" onPress={() => onSelect("2026-12-20")}>
          <Text>Pick date</Text>
        </Pressable>
      </View>
    ),
  };
});

describe("GridDateBar", () => {
  const onChangeDay = jest.fn();
  const onSelectDate = jest.fn();
  const onResetToToday = jest.fn();

  const props = {
    onChangeDay,
    onSelectDate,
    onResetToToday,
    borderColor: "#ccc",
    primaryColor: "#0a7ea4",
  };

  beforeEach(() => jest.clearAllMocks());

  it("steps back a day when the previous chevron is pressed", () => {
    render(<GridDateBar {...props} date={new Date()} />);

    fireEvent.press(screen.getByTestId("grid-nav-prev"));

    expect(onChangeDay).toHaveBeenCalledWith(-1);
  });

  it("steps forward a day when the next chevron is pressed", () => {
    render(<GridDateBar {...props} date={new Date()} />);

    fireEvent.press(screen.getByTestId("grid-nav-next"));

    expect(onChangeDay).toHaveBeenCalledWith(1);
  });

  it("passes the current local date and admin window to DatePicker and forwards picked dates", () => {
    const target = new Date(2026, 11, 5);
    render(<GridDateBar {...props} date={target} />);

    expect(screen.getByTestId("grid-date-value").props.children).toBe(isoDate(target));
    expect(screen.getByTestId("grid-date-allowpast").props.children).toBe("true");
    expect(screen.getByTestId("grid-date-maxdays").props.children).toBe(
      String(ADMIN_MAX_DAYS_AHEAD)
    );

    fireEvent.press(screen.getByTestId("grid-date-pick"));
    expect(onSelectDate).toHaveBeenCalledWith("2026-12-20");
  });

  it("resets to today when the Today button is pressed on a non-today date", () => {
    const notToday = new Date();
    notToday.setDate(notToday.getDate() + 3);
    render(<GridDateBar {...props} date={notToday} />);

    fireEvent.press(screen.getByTestId("grid-nav-today"));

    expect(onResetToToday).toHaveBeenCalledTimes(1);
  });

  it("shows the Today button for a date that is not today", () => {
    const notToday = new Date();
    notToday.setDate(notToday.getDate() + 3);
    render(<GridDateBar {...props} date={notToday} />);

    expect(screen.getByText("Today")).toBeTruthy();
  });

  it("hides the Today button when the date is already today", () => {
    render(<GridDateBar {...props} date={new Date()} />);

    expect(screen.queryByTestId("grid-nav-today")).toBeNull();
  });
});
