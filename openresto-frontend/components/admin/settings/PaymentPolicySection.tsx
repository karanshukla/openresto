import { useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Input from "@/components/common/Input";
import Select from "@/components/common/Select";
import { AnimatedAccordion } from "@/components/common/AnimatedAccordion";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { useAutosave } from "@/hooks/use-autosave";
import { adminUpdatePaymentPolicy } from "@/api/admin/restaurants";
import type { GuestPaymentMode, PaymentPolicyDto, RestaurantDto } from "@/api/restaurants";
import { formatMoney, fromMinorUnits, toMinorUnits } from "@/utils/payment";
import { AccordionCardHeader } from "./AccordionCardHeader";
import { SaveStatus } from "./SaveStatus";
import { styles as sharedStyles } from "./settings.styles";

const NO_POLICY: PaymentPolicyDto = {
  mode: "None",
  amountPerGuest: 0,
  flatAmount: 0,
  currency: null,
  minPartySize: null,
  cancellationCutoffHours: 24,
};

/** The shape the server accepts; Stripe itself turns away a code it does not support. */
const CURRENCY = /^[a-z]{3}$/;

/**
 * A location's card hold or deposit (#516), saved on its own endpoint as the admin types. Shown
 * only while the server has Stripe configured: without it the policy would not be enforced.
 *
 * @see [PaymentPolicySection.test.tsx](../../../tests/components/admin/settings/PaymentPolicySection.test.tsx)
 * — pins that a complete policy saves in minor units and that a policy charging nothing is
 * withheld with its reason on screen.
 */
export function PaymentPolicySection({
  restaurant,
  cardBg,
  borderColor,
  primaryColor,
  mutedColor,
}: {
  restaurant: RestaurantDto;
  cardBg: string;
  borderColor: string;
  primaryColor: string;
  mutedColor: string;
}) {
  const { t } = useTranslation();
  const initial = restaurant.paymentPolicy ?? NO_POLICY;
  const [expanded, setExpanded] = usePersistedState("settings:paymentPolicy:expanded", false);
  const [mode, setMode] = useState<GuestPaymentMode>(initial.mode);
  const [currency, setCurrency] = useState(initial.currency ?? "");
  const [perGuestText, setPerGuestText] = useState(
    fromMinorUnits(initial.amountPerGuest, initial.currency ?? "")
  );
  const [flatText, setFlatText] = useState(
    fromMinorUnits(initial.flatAmount, initial.currency ?? "")
  );
  const [minPartyText, setMinPartyText] = useState(initial.minPartySize?.toString() ?? "");
  const [cutoffText, setCutoffText] = useState(String(initial.cancellationCutoffHours));

  const code = currency.trim().toLowerCase();
  const currencyOk = CURRENCY.test(code);
  const perGuest = currencyOk ? toMinorUnits(perGuestText, code) : null;
  const flat = currencyOk ? toMinorUnits(flatText, code) : null;
  const minParty = minPartyText.trim() === "" ? null : Number(minPartyText);
  const cutoff = Number(cutoffText);

  const values: PaymentPolicyDto = {
    mode,
    amountPerGuest: perGuest ?? 0,
    flatAmount: flat ?? 0,
    currency: code || null,
    minPartySize: minParty,
    cancellationCutoffHours: cutoff,
  };

  const blockedReason = (() => {
    if (mode === "None") return null;
    if (!currencyOk) return t("admin.settings.paymentPolicy.currencyBlocked");
    if (perGuest === null || flat === null || perGuest + flat <= 0)
      return t("admin.settings.paymentPolicy.amountBlocked");
    if (!Number.isInteger(cutoff) || cutoff < 0 || cutoff > 720)
      return t("admin.settings.paymentPolicy.cutoffBlocked");
    if (minParty !== null && (!Number.isInteger(minParty) || minParty < 1 || minParty > 50))
      return t("admin.settings.paymentPolicy.minPartyBlocked");
    return null;
  })();

  const { status, error, retry, undo } = useAutosave({
    values,
    saved: initial,
    save: (policy) => adminUpdatePaymentPolicy(restaurant.id, policy),
    canSave: !blockedReason,
  });

  const subtitle =
    mode === "None" || !currencyOk
      ? t("admin.settings.paymentPolicy.modeNone")
      : t(
          mode === "Deposit"
            ? "admin.settings.paymentPolicy.summaryDeposit"
            : "admin.settings.paymentPolicy.summaryCardHold",
          { amount: formatMoney(perGuest ?? 0, code), flat: formatMoney(flat ?? 0, code) }
        );

  return (
    <View
      style={[sharedStyles.secCard, { backgroundColor: cardBg, borderColor }]}
      testID="payment-policy-section"
    >
      <AccordionCardHeader
        icon="card-outline"
        title={t("admin.settings.paymentPolicy.title")}
        subtitle={subtitle}
        expanded={expanded}
        onToggle={() => setExpanded((v) => !v)}
        primaryColor={primaryColor}
        mutedColor={mutedColor}
      />
      <AnimatedAccordion expanded={expanded}>
        <View style={[sharedStyles.secForm, { borderTopColor: borderColor }]}>
          <View style={sharedStyles.field}>
            <ThemedText style={[sharedStyles.fieldLabel, { color: mutedColor }]}>
              {t("admin.settings.paymentPolicy.modeLabel")}
            </ThemedText>
            <Select
              accessibilityLabel={t("admin.settings.paymentPolicy.modeLabel")}
              options={[
                { label: t("admin.settings.paymentPolicy.modeNone"), value: "None" },
                { label: t("admin.settings.paymentPolicy.modeCardHold"), value: "CardHold" },
                { label: t("admin.settings.paymentPolicy.modeDeposit"), value: "Deposit" },
              ]}
              selectedValue={mode}
              onSelect={(value) => setMode(value as GuestPaymentMode)}
            />
            <ThemedText style={[sharedStyles.fieldHint, { color: mutedColor }]}>
              {mode === "Deposit"
                ? t("admin.settings.paymentPolicy.depositHint")
                : t("admin.settings.paymentPolicy.cardHoldHint")}
            </ThemedText>
          </View>

          {mode !== "None" && (
            <>
              <View style={sharedStyles.fieldRow}>
                <View style={[sharedStyles.field, sharedStyles.fieldFlex]}>
                  <ThemedText style={[sharedStyles.fieldLabel, { color: mutedColor }]}>
                    {t("admin.settings.paymentPolicy.perGuestLabel")}
                  </ThemedText>
                  <Input
                    value={perGuestText}
                    onChangeText={setPerGuestText}
                    keyboardType="decimal-pad"
                    placeholder="0"
                  />
                </View>
                <View style={[sharedStyles.field, sharedStyles.fieldFlex]}>
                  <ThemedText style={[sharedStyles.fieldLabel, { color: mutedColor }]}>
                    {t("admin.settings.paymentPolicy.flatLabel")}
                  </ThemedText>
                  <Input
                    value={flatText}
                    onChangeText={setFlatText}
                    keyboardType="decimal-pad"
                    placeholder="0"
                  />
                </View>
                <View style={[sharedStyles.field, sharedStyles.fieldFlex]}>
                  <ThemedText style={[sharedStyles.fieldLabel, { color: mutedColor }]}>
                    {t("admin.settings.paymentPolicy.currencyLabel")}
                  </ThemedText>
                  <Input
                    value={currency}
                    onChangeText={setCurrency}
                    autoCapitalize="none"
                    maxLength={3}
                    placeholder="eur"
                  />
                </View>
              </View>
              <View style={sharedStyles.fieldRow}>
                <View style={[sharedStyles.field, sharedStyles.fieldFlex]}>
                  <ThemedText style={[sharedStyles.fieldLabel, { color: mutedColor }]}>
                    {t("admin.settings.paymentPolicy.cutoffLabel")}
                  </ThemedText>
                  <Input
                    value={cutoffText}
                    onChangeText={setCutoffText}
                    keyboardType="number-pad"
                  />
                  <ThemedText style={[sharedStyles.fieldHint, { color: mutedColor }]}>
                    {t("admin.settings.paymentPolicy.cutoffHint")}
                  </ThemedText>
                </View>
                <View style={[sharedStyles.field, sharedStyles.fieldFlex]}>
                  <ThemedText style={[sharedStyles.fieldLabel, { color: mutedColor }]}>
                    {t("admin.settings.paymentPolicy.minPartyLabel")}
                  </ThemedText>
                  <Input
                    value={minPartyText}
                    onChangeText={setMinPartyText}
                    keyboardType="number-pad"
                    placeholder="1"
                  />
                </View>
              </View>
            </>
          )}

          <SaveStatus
            status={status}
            error={error}
            onRetry={retry}
            onUndo={undo}
            mutedColor={mutedColor}
            blockedReason={blockedReason}
            testID="payment-policy-save-status"
          />
        </View>
      </AnimatedAccordion>
    </View>
  );
}

export default PaymentPolicySection;
