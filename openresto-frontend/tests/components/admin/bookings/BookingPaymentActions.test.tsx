import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { BookingPaymentActions } from "@/components/admin/bookings/BookingPaymentActions";
import type { BookingPaymentDto } from "@/api/bookings";
import { confirm } from "@/utils/confirm";

jest.mock("@/utils/confirm", () => ({ confirm: jest.fn() }));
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

  it("charges only after staff confirm", async () => {
    (confirm as jest.Mock).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const { onCharge } = renderActions(payment({ canCharge: true }));

    fireEvent.press(screen.getByText(/Charge .*120/));
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(onCharge).not.toHaveBeenCalled();

    fireEvent.press(screen.getByText(/Charge .*120/));
    await waitFor(() => expect(onCharge).toHaveBeenCalledTimes(1));
  });

  it("waives a card hold and refunds a deposit after confirming", async () => {
    (confirm as jest.Mock).mockResolvedValue(true);
    const hold = renderActions(payment({ canRelease: true }));
    fireEvent.press(screen.getByText("Waive fee"));
    await waitFor(() => expect(hold.onRelease).toHaveBeenCalled());
    expect(confirm).toHaveBeenLastCalledWith("Waive the fee and release the card?");

    const deposit = renderActions(payment({ mode: "Deposit", state: "Paid", canRelease: true }));
    fireEvent.press(screen.getByText("Refund deposit"));
    await waitFor(() => expect(deposit.onRelease).toHaveBeenCalled());
    expect(confirm).toHaveBeenLastCalledWith(expect.stringMatching(/Refund the .*120.* deposit/));
  });

  it("does nothing when staff back out of a release", async () => {
    (confirm as jest.Mock).mockResolvedValue(false);
    const { onRelease } = renderActions(payment({ canRelease: true }));
    fireEvent.press(screen.getByText("Waive fee"));
    await waitFor(() => expect(confirm).toHaveBeenCalled());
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
