import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { UpcomingDaysCard } from "@/components/admin/dashboard/UpcomingDaysCard";

jest.mock("@/context/BrandContext", () => ({
  useBrand: () => ({ primaryColor: "#0a7ea4", appName: "Open Resto" }),
}));

const days = [
  { date: "2026-03-13", bookings: 1, guests: 2 },
  { date: "2026-03-14", bookings: 12, guests: 40 },
  { date: "2026-03-15", bookings: 0, guests: 0 },
];

describe("UpcomingDaysCard", () => {
  it("renders nothing without any days", () => {
    render(<UpcomingDaysCard days={[]} onSelect={jest.fn()} />);
    expect(screen.queryByTestId("upcoming-days-card")).toBeNull();
  });

  it("lists each day with its bookings and guests, and says when there are none", () => {
    render(<UpcomingDaysCard days={days} onSelect={jest.fn()} />);
    expect(screen.getByText("Next 3 days")).toBeTruthy();
    expect(screen.getByText("1 booking · 2 guests")).toBeTruthy();
    expect(screen.getByText("12 bookings · 40 guests")).toBeTruthy();
    expect(screen.getByText("No bookings")).toBeTruthy();
  });

  it("hands back the date of the day that was pressed", () => {
    const onSelect = jest.fn();
    render(<UpcomingDaysCard days={days} onSelect={onSelect} />);
    fireEvent.press(screen.getByLabelText(/12 bookings/));
    expect(onSelect).toHaveBeenCalledWith("2026-03-14");
  });
});
