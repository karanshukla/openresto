/**
 * @jest-environment ./jest-mocks/jsdomEnvironment.js
 */
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { PaymentPolicySection } from "@/components/admin/settings/PaymentPolicySection";
import { adminUpdatePaymentPolicy } from "@/api/admin/restaurants";
import type { PaymentPolicyDto, RestaurantDto } from "@/api/restaurants";

jest.mock("@/api/admin/restaurants", () => ({ adminUpdatePaymentPolicy: jest.fn() }));
jest.mock("@/hooks/use-color-scheme", () => ({ useColorScheme: () => "light" }));
jest.mock("@/hooks/use-persisted-state", () => ({
  usePersistedState: (_key: string, _defaultValue: unknown) => {
    const { useState } = require("react");
    return useState(true);
  },
}));

const restaurant = (policy?: PaymentPolicyDto): RestaurantDto =>
  ({ id: 7, name: "R", sections: [], paymentPolicy: policy }) as unknown as RestaurantDto;

const cardHold: PaymentPolicyDto = {
  mode: "CardHold",
  amountPerGuest: 6000,
  flatAmount: 0,
  currency: "eur",
  minPartySize: null,
  cancellationCutoffHours: 8,
};

const renderSection = (policy?: PaymentPolicyDto) =>
  render(
    <PaymentPolicySection
      restaurant={restaurant(policy)}
      cardBg="#fff"
      borderColor="#ddd"
      primaryColor="#c2562b"
      mutedColor="#666"
    />
  );

const flushAutosave = async () => {
  await act(async () => {
    jest.advanceTimersByTime(1000);
  });
};

describe("PaymentPolicySection", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    (adminUpdatePaymentPolicy as jest.Mock).mockResolvedValue(null);
  });
  afterEach(() => jest.useRealTimers());

  it("saves nothing while unchanged", async () => {
    renderSection(cardHold);
    await flushAutosave();
    expect(adminUpdatePaymentPolicy).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue("60")).toBeTruthy();
  });

  it("saves an edit in minor units", async () => {
    renderSection(cardHold);

    fireEvent.changeText(screen.getByDisplayValue("60"), "60.50");
    fireEvent.changeText(screen.getByDisplayValue("8"), "12");
    await flushAutosave();

    expect(adminUpdatePaymentPolicy).toHaveBeenLastCalledWith(7, {
      ...cardHold,
      amountPerGuest: 6050,
      cancellationCutoffHours: 12,
    });
  });

  it("withholds a policy that charges nothing, and says why", async () => {
    renderSection(cardHold);

    fireEvent.changeText(screen.getByDisplayValue("60"), "");
    await flushAutosave();

    expect(adminUpdatePaymentPolicy).not.toHaveBeenCalled();
    expect(screen.getByText(/set an amount per guest/)).toBeTruthy();
  });

  it.each([
    ["currency", "eu", /three-letter currency code/],
    ["currency", "€", /three-letter currency code/],
    ["cutoff", "721", /whole number of hours/],
    ["minParty", "0", /between 1 and 50/],
  ])("withholds a bad %s", async (field, value, reason) => {
    renderSection(cardHold);
    const input =
      field === "currency"
        ? screen.getByDisplayValue("eur")
        : field === "cutoff"
          ? screen.getByDisplayValue("8")
          : screen.getByPlaceholderText("1");

    fireEvent.changeText(input, value);
    await flushAutosave();

    expect(adminUpdatePaymentPolicy).not.toHaveBeenCalled();
    expect(screen.getByText(reason)).toBeTruthy();
  });

  it("starts from no policy and hides the amounts until a mode is chosen", () => {
    renderSection();
    expect(screen.queryByPlaceholderText("eur")).toBeNull();
    expect(screen.getAllByText("No card needed").length).toBeGreaterThan(0);
  });

  it("summarises a deposit in the header", () => {
    renderSection({ ...cardHold, mode: "Deposit", flatAmount: 500 });
    expect(screen.getByText(/Deposit · .*60.* per guest \+ .*5/)).toBeTruthy();
  });
});
