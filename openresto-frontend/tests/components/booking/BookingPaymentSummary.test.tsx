import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import BookingPaymentSummary from "@/components/booking/BookingPaymentSummary";
import type { BookingPaymentDto } from "@/api/bookings";
import { openCheckout } from "@/utils/openCheckout";

jest.mock("@/utils/openCheckout", () => ({ openCheckout: jest.fn() }));
jest.mock("@/hooks/use-color-scheme", () => ({ useColorScheme: () => "light" }));

const payment = (overrides: Partial<BookingPaymentDto> = {}): BookingPaymentDto => ({
  mode: "CardHold",
  state: "Held",
  amount: 12000,
  currency: "eur",
  cancellationCutoffHours: 8,
  ...overrides,
});

describe("BookingPaymentSummary", () => {
  beforeEach(() => jest.clearAllMocks());

  it.each([
    [payment(), /Card on file\. .*120.* less than 8 hours before/],
    [payment({ cancellationCutoffHours: 1 }), /less than 1 hour before/],
    [payment({ mode: "Deposit", state: "Paid" }), /Deposit of .*120.* paid/],
    [payment({ mode: "Deposit", state: "Refunded" }), /deposit has been refunded/],
    [payment({ state: "Released" }), /card hold was released/],
    [payment({ state: "Charged" }), /fee was charged to your card/],
    [payment({ state: "ChargeFailed" }), /Card on file/],
    [payment({ state: "Pending" }), /once a card is saved/],
    [payment({ mode: "Deposit", state: "Pending" }), /once the .*120.* deposit is paid/],
  ])("words the %#th state", (p, expected) => {
    render(<BookingPaymentSummary payment={p} />);
    expect(screen.getByText(expected)).toBeTruthy();
  });

  it("offers the way back to Checkout while pending", () => {
    render(
      <BookingPaymentSummary
        payment={payment({ state: "Pending", checkoutUrl: "https://checkout.stripe.com/c/x" })}
      />
    );

    fireEvent.press(screen.getByTestId("booking-continue-to-payment"));

    expect(openCheckout).toHaveBeenCalledWith("https://checkout.stripe.com/c/x");
  });

  it("offers no payment button once paid", () => {
    render(<BookingPaymentSummary payment={payment({ checkoutUrl: "https://x" })} />);
    expect(screen.queryByTestId("booking-continue-to-payment")).toBeNull();
  });
});
