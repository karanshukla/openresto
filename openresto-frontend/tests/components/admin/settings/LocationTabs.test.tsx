/**
 * @jest-environment ./jest-mocks/jsdomEnvironment.js
 */
import { useState } from "react";
import { Text } from "react-native";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { RestaurantInfoForm } from "@/components/admin/settings/RestaurantInfoForm";
import type { LocationTab } from "@/components/admin/settings/locationTabs";
import { updateRestaurant, type RestaurantDto } from "@/api/restaurants";

jest.mock("@/api/restaurants", () => ({ updateRestaurant: jest.fn() }));
jest.mock("@/context/BrandContext", () => {
  const brand = { primaryColor: "#0a7ea4", appName: "Open Resto", paymentsEnabled: true };
  return { useBrand: () => brand };
});

const restaurant = {
  id: 1,
  name: "Test Resto",
  openTime: "09:00",
  closeTime: "22:00",
  openDays: "1,2,3,4,5",
  timezone: "UTC",
  sections: [],
} as RestaurantDto;

function Form() {
  const [tab, setTab] = useState<LocationTab>("details");
  return (
    <RestaurantInfoForm
      restaurant={restaurant}
      onSaved={jest.fn()}
      tab={tab}
      onSelectTab={setTab}
      imageCard={<Text>image card</Text>}
      archiveCard={<Text>archive card</Text>}
      scheduleNotice={<Text>schedule notice</Text>}
      sectionsCard={<Text>sections card</Text>}
    />
  );
}

const openTab = (name: string) => fireEvent.press(screen.getByRole("tab", { name }));

const afterAutosaveDelay = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 900));
  });

describe("location settings tabs", () => {
  beforeEach(() => jest.clearAllMocks());

  it.each([
    ["Details", ["Basic Info", "image card", "Menu", "Contact", "Location Tags", "archive card"]],
    ["Hours", ["schedule notice", "Opening Hours", "Dates", "UTC"]],
    ["Bookings", ["Walk-in Policy", "Booking Settings", "Online booking limits"]],
    ["Tables", ["sections card", "Table assignment"]],
  ])("shows only its own cards on %s", (name, cards) => {
    render(<Form />);
    openTab(name);

    expect(screen.getAllByTestId(/^location-panel-/)).toHaveLength(1);
    const panel = within(screen.getByTestId(`location-panel-${name.toLowerCase()}`));
    for (const card of cards) expect(panel.getAllByText(card).length).toBeGreaterThan(0);
  });

  it("puts the payment policy with the booking rules", () => {
    render(<Form />);
    expect(screen.queryByTestId("payment-policy-section")).toBeNull();
    openTab("Bookings");
    expect(screen.getByTestId("payment-policy-section")).toBeTruthy();
  });

  it("marks the open tab as the selected one", () => {
    render(<Form />);
    openTab("Hours");
    expect(screen.getByRole("tab", { name: "Hours", selected: true })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Details", selected: false })).toBeTruthy();
  });

  it("keeps an unsaved draft across a tab switch, and still saves it", async () => {
    (updateRestaurant as jest.Mock).mockResolvedValue({ ...restaurant, name: "Renamed" });
    render(<Form />);
    fireEvent.changeText(screen.getByDisplayValue("Test Resto"), "Renamed");
    openTab("Tables");
    await afterAutosaveDelay();

    expect(updateRestaurant).toHaveBeenCalledTimes(1);
    expect(updateRestaurant).toHaveBeenCalledWith(1, expect.objectContaining({ name: "Renamed" }));
    openTab("Details");
    expect(screen.getByDisplayValue("Renamed")).toBeTruthy();
  });

  it("states a paused save plainly on the tab at fault", () => {
    render(<Form />);
    openTab("Bookings");
    fireEvent.changeText(screen.getByTestId("max-days-ahead-input"), "900");

    expect(screen.getByTestId("location-save-status")).toHaveTextContent(
      "Days ahead must be a whole number from 0 to 365."
    );
  });

  it("names the tab at fault when the bad value is on another one", () => {
    render(<Form />);
    openTab("Bookings");
    fireEvent.changeText(screen.getByTestId("max-days-ahead-input"), "900");
    openTab("Hours");

    expect(screen.getByTestId("location-save-status")).toHaveTextContent(
      "Bookings tab: Days ahead must be a whole number from 0 to 365."
    );
    expect(screen.getByRole("tab", { name: "Bookings, needs attention" })).toBeTruthy();
  });
});
