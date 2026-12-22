/**
 * @jest-environment ./jest-mocks/jsdomEnvironment.js
 */
import React from "react";
import { StyleSheet } from "react-native";
import { render, screen, fireEvent } from "@testing-library/react-native";
import TimePicker, { generateTimeOptions } from "@/components/common/TimePicker";
import { Icon } from "@/components/common/Icon";
import { getThemeColors } from "@/theme/theme";

jest.mock("@/context/BrandContext", () => ({
  // A brand colour of its own, so the picker sits on the cool neutrals.
  useBrand: jest.fn(() => ({ appName: "Test App", primaryColor: "#000" })),
}));

jest.mock("@/utils/haptics", () => ({
  haptics: { selection: jest.fn(), press: jest.fn(), outcome: jest.fn() },
}));

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => "light",
}));

/**
 * The picker is a `Select` over the slots between its bounds — two hand-rolled modals, one per
 * platform, collapsed into the one control (issue #348). What is left to pin is the wiring:
 * that the bounds reach the options, that a pick comes back as an "HH:mm" string, and that the
 * `Select` underneath is still a value picker rather than a menu.
 */
describe("TimePicker", () => {
  const onSelect = jest.fn();

  beforeEach(() => jest.clearAllMocks());

  it("shows the chosen time on the trigger", () => {
    render(<TimePicker selectedTime="19:00" onSelect={onSelect} />);

    expect(screen.getByText("19:00")).toBeTruthy();
  });

  it("asks for a time when none is chosen", () => {
    render(<TimePicker onSelect={onSelect} />);

    expect(screen.getByText("Select a time")).toBeTruthy();
  });

  it("hands back the slot as an HH:mm string", () => {
    render(<TimePicker selectedTime="19:00" onSelect={onSelect} />);
    fireEvent.press(screen.getByText("19:00"));

    fireEvent.press(screen.getByLabelText("09:15"));

    expect(onSelect).toHaveBeenCalledWith("09:15");
  });

  it("offers only the slots between its bounds", () => {
    render(<TimePicker onSelect={onSelect} minTime="18:00" maxTime="19:00" />);
    fireEvent.press(screen.getByText("Select a time"));

    expect(screen.getAllByRole("option")).toHaveLength(5);
    expect(screen.queryByLabelText("09:00")).toBeNull();
  });

  it("offers nothing between two windows", () => {
    render(
      <TimePicker
        onSelect={onSelect}
        minTime="12:00"
        maxTime="18:00"
        windows={[
          { min: "12:00", max: "12:30" },
          { min: "17:30", max: "18:00" },
        ]}
      />
    );
    fireEvent.press(screen.getByText("Select a time"));

    expect(screen.getAllByRole("option")).toHaveLength(6);
    expect(screen.queryByLabelText("15:00")).toBeNull();
  });

  it("offers slots wrapping past midnight when maxTime is after midnight", () => {
    render(<TimePicker onSelect={onSelect} minTime="23:30" maxTime="00:30" />);
    fireEvent.press(screen.getByText("Select a time"));

    expect(screen.getAllByRole("option")).toHaveLength(5);
    fireEvent.press(screen.getByLabelText("00:15"));
    expect(onSelect).toHaveBeenCalledWith("00:15");
  });

  it("renders a moon icon only on after-midnight options of an overnight window", () => {
    render(<TimePicker onSelect={onSelect} minTime="22:00" maxTime="02:00" />);
    fireEvent.press(screen.getByText("Select a time"));

    const options = screen.getAllByRole("option");
    const hasMoon = (opt: (typeof options)[number]) =>
      opt.findAllByType(Icon).some((n) => n.props.name === "moon-outline");
    const beforeMidnight = options.filter((o) => !hasMoon(o));
    const afterMidnight = options.filter(hasMoon);

    expect(options).toHaveLength(17);
    expect(beforeMidnight).toHaveLength(8);
    expect(afterMidnight).toHaveLength(9);
    expect(afterMidnight[0].props.accessibilityLabel).toBe("00:00");
    expect(afterMidnight[afterMidnight.length - 1].props.accessibilityLabel).toBe("02:00");
  });

  it("renders options before mutedBeforeMinutes muted and crossed out while keeping them selectable", () => {
    render(
      <TimePicker
        onSelect={onSelect}
        minTime="22:00"
        maxTime="02:00"
        mutedBeforeMinutes={24 * 60 + 30}
      />
    );
    fireEvent.press(screen.getByText("Select a time"));

    const options = screen.getAllByRole("option");
    const isPastStyled = (opt: (typeof options)[number]) => {
      const style = StyleSheet.flatten(screen.getByText(opt.props.accessibilityLabel).props.style);
      return (
        style.color === getThemeColors(false, "cool").muted &&
        style.textDecorationLine === "line-through"
      );
    };
    const mutedOptions = options.filter(isPastStyled);
    const upcomingOptions = options.filter((o) => !isPastStyled(o));

    expect(mutedOptions).toHaveLength(10);
    expect(upcomingOptions).toHaveLength(7);
    expect(upcomingOptions[0].props.accessibilityLabel).toBe("00:30");

    fireEvent.press(screen.getByLabelText("00:15"));
    expect(onSelect).toHaveBeenCalledWith("00:15");
  });

  it("hides options before hideBeforeMinutes while keeping after-midnight slots visible", () => {
    render(
      <TimePicker
        onSelect={onSelect}
        minTime="22:00"
        maxTime="02:00"
        hideBeforeMinutes={23 * 60 + 15}
      />
    );
    fireEvent.press(screen.getByText("Select a time"));

    const options = screen.getAllByRole("option");
    const hasMoon = (opt: (typeof options)[number]) =>
      opt.findAllByType(Icon).some((n) => n.props.name === "moon-outline");
    const beforeMidnight = options.filter((o) => !hasMoon(o));
    const afterMidnight = options.filter(hasMoon);

    expect(options).toHaveLength(12);
    expect(beforeMidnight).toHaveLength(3);
    expect(afterMidnight).toHaveLength(9);
    expect(screen.queryByLabelText("23:00")).toBeNull();
    expect(options[0].props.accessibilityLabel).toBe("23:15");
  });

  it("names itself for a screen reader, alongside the time it holds", () => {
    render(<TimePicker selectedTime="19:00" onSelect={onSelect} />);

    expect(screen.getByLabelText("Time, 19:00")).toBeTruthy();
    expect(screen.getByRole("combobox")).toBeTruthy();
  });

  it("steps options by intervalMinutes when provided", () => {
    render(<TimePicker onSelect={onSelect} minTime="18:00" maxTime="20:00" intervalMinutes={30} />);
    fireEvent.press(screen.getByText("Select a time"));

    expect(screen.getAllByRole("option")).toHaveLength(5);
    expect(screen.getByLabelText("18:00")).toBeTruthy();
    expect(screen.getByLabelText("18:30")).toBeTruthy();
    expect(screen.queryByLabelText("18:15")).toBeNull();
  });

  it("still exports the slot generator its callers reach for", () => {
    expect(generateTimeOptions("09:00", "09:30")).toEqual([
      { label: "09:00", value: "09:00" },
      { label: "09:15", value: "09:15" },
      { label: "09:30", value: "09:30" },
    ]);
    expect(generateTimeOptions("09:00", "11:00", 60)).toEqual([
      { label: "09:00", value: "09:00" },
      { label: "10:00", value: "10:00" },
      { label: "11:00", value: "11:00" },
    ]);
  });
});
