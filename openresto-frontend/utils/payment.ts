import type { PaymentPolicyDto, RestaurantDto } from "@/api/restaurants";
import { getActiveLocale } from "@/utils/locale";

export interface PaymentRequirement {
  mode: "CardHold" | "Deposit";
  /** Minor units (cents). */
  amount: number;
  currency: string;
  cancellationCutoffHours: number;
}

/**
 * What a party of `seats` owes at `restaurant`, or null when nothing. Mirrors the server's
 * `GuestPaymentPolicy.For`, which decides; this only lets the form say it before the guest books.
 *
 * @see [payment.test.ts](../tests/utils/payment.test.ts) — pins the per-guest arithmetic and the
 * minimum party size on both sides.
 */
export function paymentRequirementFor(
  restaurant: Pick<RestaurantDto, "paymentPolicy">,
  seats: number,
  paymentsEnabled: boolean | undefined
): PaymentRequirement | null {
  const policy: PaymentPolicyDto | undefined = restaurant.paymentPolicy;
  if (!paymentsEnabled || !policy || policy.mode === "None" || !policy.currency) return null;
  if (policy.minPartySize != null && seats < policy.minPartySize) return null;

  const amount = policy.amountPerGuest * seats + policy.flatAmount;
  if (amount <= 0) return null;
  return {
    mode: policy.mode,
    amount,
    currency: policy.currency,
    cancellationCutoffHours: policy.cancellationCutoffHours,
  };
}

/** The currency's own number of decimals, so a yen amount is not divided by 100. */
export function minorUnitDigits(currency: string): number {
  return (
    new Intl.NumberFormat("en", {
      style: "currency",
      currency: currency.toUpperCase(),
    }).resolvedOptions().maximumFractionDigits ?? 2
  );
}

/** Formats an amount in minor units (cents) in the viewer's language. */
export function formatMoney(amount: number, currency: string): string {
  const code = currency.toUpperCase();
  return new Intl.NumberFormat(getActiveLocale(), { style: "currency", currency: code }).format(
    amount / 10 ** minorUnitDigits(code)
  );
}

/** Converts a typed major-unit amount ("60" or "60.50") to minor units, or null when it is not a number. */
export function toMinorUnits(value: string, currency: string): number | null {
  const trimmed = value.trim().replace(",", ".");
  if (trimmed === "") return 0;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(parsed * 10 ** minorUnitDigits(currency || "eur"));
}

/** The major-unit text for an amount held in minor units, for an input's initial value. */
export function fromMinorUnits(amount: number, currency: string): string {
  if (amount === 0) return "";
  return String(amount / 10 ** minorUnitDigits(currency || "eur"));
}
