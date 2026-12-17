import {
  formatMoney,
  fromMinorUnits,
  minorUnitDigits,
  paymentRequirementFor,
  toMinorUnits,
} from "@/utils/payment";
import type { PaymentPolicyDto } from "@/api/restaurants";

const policy = (
  overrides: Partial<PaymentPolicyDto> = {}
): { paymentPolicy: PaymentPolicyDto } => ({
  paymentPolicy: {
    mode: "CardHold",
    amountPerGuest: 6000,
    flatAmount: 500,
    currency: "eur",
    minPartySize: null,
    cancellationCutoffHours: 8,
    ...overrides,
  },
});

describe("paymentRequirementFor", () => {
  it("charges per guest plus the flat amount", () => {
    expect(paymentRequirementFor(policy(), 4, true)).toEqual({
      mode: "CardHold",
      amount: 24_500,
      currency: "eur",
      cancellationCutoffHours: 8,
    });
  });

  it("asks nothing while the server has no Stripe", () => {
    expect(paymentRequirementFor(policy(), 4, false)).toBeNull();
  });

  it("asks nothing of a location without a policy", () => {
    expect(paymentRequirementFor({}, 4, true)).toBeNull();
    expect(paymentRequirementFor(policy({ mode: "None" }), 4, true)).toBeNull();
    expect(paymentRequirementFor(policy({ currency: null }), 4, true)).toBeNull();
  });

  it("skips a party below the minimum and applies at it", () => {
    expect(paymentRequirementFor(policy({ minPartySize: 6 }), 5, true)).toBeNull();
    expect(paymentRequirementFor(policy({ minPartySize: 6 }), 6, true)).not.toBeNull();
  });

  it("asks nothing when the amount comes to zero", () => {
    expect(paymentRequirementFor(policy({ amountPerGuest: 0, flatAmount: 0 }), 2, true)).toBeNull();
  });
});

describe("money", () => {
  it("knows a currency's decimals", () => {
    expect(minorUnitDigits("eur")).toBe(2);
    expect(minorUnitDigits("jpy")).toBe(0);
  });

  it("formats minor units", () => {
    expect(formatMoney(6000, "eur")).toMatch(/60/);
    expect(formatMoney(6000, "jpy")).toMatch(/6,000|6 000|6\.000/);
  });

  it("converts a typed amount to minor units", () => {
    expect(toMinorUnits("60", "eur")).toBe(6000);
    expect(toMinorUnits("60,50", "eur")).toBe(6050);
    expect(toMinorUnits(" ", "eur")).toBe(0);
    expect(toMinorUnits("abc", "eur")).toBeNull();
    expect(toMinorUnits("-1", "eur")).toBeNull();
    expect(toMinorUnits("5", "")).toBe(500);
  });

  it("shows minor units back as a typed amount", () => {
    expect(fromMinorUnits(6050, "eur")).toBe("60.5");
    expect(fromMinorUnits(0, "eur")).toBe("");
    expect(fromMinorUnits(500, "")).toBe("5");
  });
});
