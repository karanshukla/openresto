import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { buildUrl } from "@/api/client";
import { Icon } from "@/components/common/Icon";
import { ThemedText } from "@/components/themed-text";
import { useAppTheme } from "@/hooks/use-app-theme";
import { solveCapChallenge, type CapChallengeSpec } from "@/utils/capSolver";
import { haptics } from "@/utils/haptics";
import type { BookingCaptchaProps } from "./BookingCaptcha";
import { styles } from "./BookingCaptcha.styles";

type CaptchaState = "idle" | "verifying" | "verified" | "error";

interface ChallengePayload {
  challenge: CapChallengeSpec;
  token: string;
}

interface RedeemPayload {
  success: boolean;
  token?: string;
}

/**
 * Native iOS/Android counterpart to `<cap-widget>`: talks to the same `/api/cap/challenge` and
 * `/api/cap/redeem` endpoints and solves the SHA-256 proof of work in pure JS so admins can enable
 * spam protection without locking out native guest app users.
 */
export default function BookingCaptcha({ onTokenChange, resetKey }: BookingCaptchaProps) {
  const { t } = useTranslation();
  const { colors, primaryColor } = useAppTheme();
  const [state, setState] = useState<CaptchaState>("idle");
  const abortRef = useRef<AbortController | null>(null);
  const lastResetKeyRef = useRef(resetKey);

  useEffect(() => {
    if (lastResetKeyRef.current === resetKey) return;
    lastResetKeyRef.current = resetKey;
    abortRef.current?.abort();
    abortRef.current = null;
    setState("idle");
    onTokenChange(null);
  }, [resetKey, onTokenChange]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleVerify = useCallback(async () => {
    if (state === "verifying" || state === "verified") return;

    haptics.selection();
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setState("verifying");

    try {
      const challengeRes = await fetch(buildUrl("/cap/challenge"), {
        method: "POST",
        signal: controller.signal,
      });
      if (!challengeRes.ok) throw new Error("Challenge request failed");
      const challengeData = (await challengeRes.json()) as ChallengePayload;

      const solutions = await solveCapChallenge(
        challengeData.challenge,
        challengeData.token,
        controller.signal
      );

      const redeemRes = await fetch(buildUrl("/cap/redeem"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: challengeData.token, solutions }),
        signal: controller.signal,
      });
      if (!redeemRes.ok) throw new Error("Redeem request failed");
      const redeemData = (await redeemRes.json()) as RedeemPayload;
      if (!redeemData.success || !redeemData.token) throw new Error("Verification rejected");

      setState("verified");
      onTokenChange(redeemData.token);
    } catch {
      if (controller.signal.aborted) return;
      setState("error");
      onTokenChange(null);
    }
  }, [state, onTokenChange]);

  const label =
    state === "verifying"
      ? t("booking.captcha.verifyingLabel")
      : state === "verified"
        ? t("booking.captcha.verifiedLabel")
        : state === "error"
          ? t("booking.captcha.errorLabel")
          : t("booking.captcha.verifyLabel");

  return (
    <View style={styles.wrapper} testID="booking-captcha">
      <Pressable
        onPress={handleVerify}
        disabled={state === "verifying" || state === "verified"}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: state === "verified", busy: state === "verifying" }}
        accessibilityLabel={label}
        style={[
          styles.nativeButton,
          {
            backgroundColor: colors.card,
            borderColor: state === "error" ? colors.error : colors.border,
          },
        ]}
      >
        <View
          style={[
            styles.checkbox,
            {
              borderColor:
                state === "verified"
                  ? primaryColor
                  : state === "error"
                    ? colors.error
                    : colors.border,
              backgroundColor: state === "verified" ? primaryColor : "transparent",
            },
          ]}
        >
          {state === "verifying" ? (
            <ActivityIndicator size="small" color={primaryColor} />
          ) : state === "verified" ? (
            <Icon name="checkmark" size={14} color="#ffffff" />
          ) : state === "error" ? (
            <Icon name="alert-circle-outline" size={16} color={colors.error} />
          ) : null}
        </View>
        <ThemedText style={[styles.label, state === "error" && { color: colors.error }]}>
          {label}
        </ThemedText>
      </Pressable>
    </View>
  );
}
