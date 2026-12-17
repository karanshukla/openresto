import { View } from "react-native";
import { useTranslation } from "react-i18next";
import type { BookingPaymentDto } from "@/api/bookings";
import Button from "@/components/common/Button";
import { ThemedText } from "@/components/themed-text";
import { useAppTheme } from "@/hooks/use-app-theme";
import { formatMoney } from "@/utils/payment";
import { openCheckout } from "@/utils/openCheckout";
import { styles } from "./BookingPaymentSummary.styles";

/**
 * The card hold or deposit behind a booking, as the guest needs to know it: what was taken or
 * saved, what happens if they cancel late, and, while it is unpaid, the way back to Checkout.
 *
 * @see [BookingPaymentSummary.test.tsx](../../tests/components/booking/BookingPaymentSummary.test.tsx)
 * — pins the wording for each state and the Continue to payment button while pending.
 */
export default function BookingPaymentSummary({
  payment,
  separator,
}: {
  payment: BookingPaymentDto;
  separator?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const amount = formatMoney(payment.amount, payment.currency);
  const count = payment.cancellationCutoffHours;

  const body = (() => {
    switch (payment.state) {
      case "Pending":
        return payment.mode === "Deposit"
          ? t("booking.payment.pendingDeposit", { amount })
          : t("booking.payment.pendingCardHold", { amount });
      case "Paid":
        return t("booking.payment.paid", { amount, count });
      case "Refunded":
        return t("booking.payment.refunded", { amount });
      case "Released":
        return t("booking.payment.released");
      case "Charged":
        return t("booking.payment.charged", { amount });
      default:
        return t("booking.payment.held", { amount, count });
    }
  })();

  return (
    <>
      {separator}
      <View style={styles.section} testID="booking-payment-summary">
        <ThemedText style={[styles.body, { color: colors.muted }]}>{body}</ThemedText>
        {payment.state === "Pending" && payment.checkoutUrl && (
          <Button
            size="md"
            icon="card-outline"
            onPress={() => openCheckout(payment.checkoutUrl!)}
            testID="booking-continue-to-payment"
          >
            {t("booking.form.continueToPaymentLabel")}
          </Button>
        )}
      </View>
    </>
  );
}
