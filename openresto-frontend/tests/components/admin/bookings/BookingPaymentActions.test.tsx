import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { BookingPaymentActions } from "@/components/admin/bookings/BookingPaymentActions";
import type { BookingPaymentDto } from "@/api/bookings";

jest.mock("@/components/common/ConfirmModal", () => require("@/jest-mocks/ConfirmModal"));
jest.mock("@/hooks/use-color-scheme", () => ({ useColorScheme: () => "light" }));

const payment = (overrides: Partial<BookingPaymentDto> = {}): BookingPaymentDto => ({
  mode: "CardHold",
  state: "Held",
  amount: 12000,
  currency: "eur",
  cancellationCutoffHours: 8,
  canCharge: false,
  canRelease: false,
  ...overrides,
});

const renderActions = (p: BookingPaymentDto) => {
  const onCharge = jest.fn();
  const onRelease = jest.fn();
  render(
    <BookingPaymentActions
      payment={p}
      busy={false}
      onCharge={onCharge}
      onRelease={onRelease}
      borderColor="#ddd"
      mutedColor="#666"
    />
  );
  return { onCharge, onRelease };
};

describe("BookingPaymentActions", () => {
  beforeEach(() => jest.clearAllMocks());

  it("offers no action the server did not allow", () => {
    renderActions(payment());
    expect(screen.queryByText(/Charge/)).toBeNull();
    expect(screen.queryByText("Waive fee")).toBeNull();
  });

  it("charges only after staff confirm", () => {
    const { onCharge } = renderActions(payment({ canCharge: true }));

    fireEvent.press(screen.getByText(/^Charge .*120/));
    expect(screen.getByText(/to the guest's card\?/)).toBeTruthy();
    fireEvent.press(screen.getByText("Cancel"));
    expect(screen.queryByTestId("confirm-modal")).toBeNull();
    expect(onCharge).not.toHaveBeenCalled();

    fireEvent.press(screen.getByText(/^Charge .*120/));
    fireEvent.press(screen.getByText("Confirm"));
    expect(onCharge).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("confirm-modal")).toBeNull();
  });

  it("waives a card hold and refunds a deposit after confirming", () => {
    const hold = renderActions(payment({ canRelease: true }));
    fireEvent.press(screen.getByText("Waive fee"));
    expect(screen.getByText("Waive the fee and release the card?")).toBeTruthy();
    fireEvent.press(screen.getByText("Confirm"));
    expect(hold.onRelease).toHaveBeenCalledTimes(1);

    const deposit = renderActions(payment({ mode: "Deposit", state: "Paid", canRelease: true }));
    fireEvent.press(screen.getByText("Refund deposit"));
    expect(screen.getByText(/Refund the .*120.* deposit/)).toBeTruthy();
    fireEvent.press(screen.getByText("Confirm"));
    expect(deposit.onRelease).toHaveBeenCalledTimes(1);
  });

  it("does nothing when staff back out of a release", () => {
    const { onRelease } = renderActions(payment({ canRelease: true }));
    fireEvent.press(screen.getByText("Waive fee"));
    fireEvent.press(screen.getByText("Cancel"));
    expect(screen.queryByTestId("confirm-modal")).toBeNull();
    expect(onRelease).not.toHaveBeenCalled();
  });

  it.each([
    [payment({ state: "Pending" }), /hasn't finished paying/],
    [payment({ mode: "Deposit", state: "Paid" }), /deposit paid/],
    [payment({ state: "Charged" }), /fee charged/],
    [payment({ state: "Released" }), /Card hold released/],
    [payment({ mode: "Deposit", state: "Refunded" }), /deposit refunded/],
    [
      payment({ state: "ChargeFailed", failureCode: "authentication_required" }),
      /needs the guest to approve/,
    ],
    [
      payment({ state: "ChargeFailed", failureCode: "card_declined" }),
      /declined \(card_declined\)/,
    ],
    [payment({ state: "ChargeFailed", failureCode: null }), /declined \(\)/],
  ])("describes the %#th state", (p, expected) => {
    renderActions(p);
    expect(screen.getByText(expected)).toBeTruthy();
  });
});
