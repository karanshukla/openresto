import { useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import type { BookingPaymentDto } from "@/api/bookings";
import { ThemedText } from "@/components/themed-text";
import Button from "@/components/common/Button";
import { ButtonRow } from "@/components/common/ButtonRow";
import ConfirmModal from "@/components/common/ConfirmModal";
import { Icon } from "@/components/common/Icon";
import { formatMoney } from "@/utils/payment";
import { bookingDetailStyles as styles } from "./booking-detail.styles";

/** Stripe's decline code for a saved card whose issuer wants the guest to approve the charge. */
const AUTHENTICATION_REQUIRED = "authentication_required";

function stateLine(payment: BookingPaymentDto, amount: string, t: TFunction): string {
  switch (payment.state) {
    case "Pending":
      return t("admin.bookings.detail.payment.pending");
    case "Held":
      return t("admin.bookings.detail.payment.held", { amount });
    case "Paid":
      return t("admin.bookings.detail.payment.paid", { amount });
    case "Charged":
      return t("admin.bookings.detail.payment.charged", { amount });
    case "Released":
      return t("admin.bookings.detail.payment.released");
    case "Refunded":
      return t("admin.bookings.detail.payment.refunded", { amount });
    default:
      return payment.failureCode === AUTHENTICATION_REQUIRED
        ? t("admin.bookings.detail.payment.needsAuthentication")
        : t("admin.bookings.detail.payment.declined", { code: payment.failureCode ?? "" });
  }
}

/**
 * The card hold or deposit behind a booking, and what staff can do with it. The server decides
 * when a fee can be charged (a no-show, or a cancellation inside the cutoff) and when it can be
 * released, so this only offers what `canCharge`/`canRelease` allow.
 *
 * @see [BookingPaymentActions.test.tsx](../../../tests/components/admin/bookings/BookingPaymentActions.test.tsx)
 * — pins that only the offered actions show, that each asks first, and the authentication wording.
 */
export function BookingPaymentActions({
  payment,
  busy,
  onCharge,
  onRelease,
  borderColor,
  mutedColor,
}: {
  payment: BookingPaymentDto;
  busy: boolean;
  onCharge: () => void;
  onRelease: () => void;
  borderColor: string;
  mutedColor: string;
}) {
  const { t } = useTranslation();
  const amount = formatMoney(payment.amount, payment.currency);
  const isDeposit = payment.mode === "Deposit";

  const [confirming, setConfirming] = useState<"charge" | "release" | null>(null);
  const stopConfirming = () => setConfirming(null);

  const chargeLabel = t("admin.bookings.detail.payment.charge", { amount });
  const releaseLabel = isDeposit
    ? t("admin.bookings.detail.payment.refund")
    : t("admin.bookings.detail.payment.waive");

  return (
    <View style={[styles.section, { borderColor }]} testID="payment-section">
      <View style={styles.sectionHeader}>
        <Icon name="card-outline" size="md" color={mutedColor} />
        <ThemedText style={[styles.sectionTitle, { color: mutedColor }]}>
          {isDeposit
            ? t("admin.bookings.detail.payment.depositTitle")
            : t("admin.bookings.detail.payment.cardHoldTitle")}
        </ThemedText>
      </View>
      <ThemedText>{stateLine(payment, amount, t)}</ThemedText>
      {(payment.canCharge || payment.canRelease) && (
        <ButtonRow align="start">
          {payment.canRelease && (
            <Button
              variant="secondary"
              tone="neutral"
              size="md"
              onPress={() => setConfirming("release")}
              disabled={busy}
            >
              {releaseLabel}
            </Button>
          )}
          {payment.canCharge && (
            <Button
              size="md"
              onPress={() => setConfirming("charge")}
              disabled={busy}
              loading={busy}
            >
              {chargeLabel}
            </Button>
          )}
        </ButtonRow>
      )}

      <ConfirmModal
        visible={confirming === "charge"}
        title={chargeLabel}
        message={t("admin.bookings.detail.payment.confirmCharge", { amount })}
        onConfirm={() => {
          stopConfirming();
          onCharge();
        }}
        onCancel={stopConfirming}
      />

      <ConfirmModal
        visible={confirming === "release"}
        title={releaseLabel}
        message={
          isDeposit
            ? t("admin.bookings.detail.payment.confirmRefund", { amount })
            : t("admin.bookings.detail.payment.confirmWaive")
        }
        onConfirm={() => {
          stopConfirming();
          onRelease();
        }}
        onCancel={stopConfirming}
      />
    </View>
  );
}
