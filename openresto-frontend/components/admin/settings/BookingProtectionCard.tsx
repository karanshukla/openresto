import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { AnimatedAccordion } from "@/components/common/AnimatedAccordion";
import { ThemedText } from "@/components/themed-text";
import { useBrand } from "@/context/BrandContext";
import { useAppTheme } from "@/hooks/use-app-theme";
import { useAutosave } from "@/hooks/use-autosave";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { AccordionCardHeader } from "./AccordionCardHeader";
import { saveBrandFields } from "./brandAutosave";
import { styles } from "./BookingProtectionCard.styles";
import { SaveStatus } from "./SaveStatus";
import { styles as settingsStyles } from "./settings.styles";
import { ToggleSwitch } from "./settingsShared";

/**
 * Instance-wide toggle for Cap proof-of-work verification on public table bookings.
 * Off by default so genuine diners face zero friction; admins can enable it if they receive
 * spam or bogus bookings.
 */
export function BookingProtectionCard({
  borderColor,
  mutedColor,
  cardBg,
}: {
  borderColor: string;
  mutedColor: string;
  cardBg: string;
}) {
  const { t } = useTranslation();
  const brand = useBrand();
  const { primaryColor } = useAppTheme();
  const [bookingCaptchaEnabled, setBookingCaptchaEnabled] = useState(
    Boolean(brand.bookingCaptchaEnabled)
  );
  const [expanded, setExpanded] = usePersistedState("settings:bookingProtection:expanded", true);

  const { status, error, retry, undo } = useAutosave({
    values: { bookingCaptchaEnabled },
    saved: { bookingCaptchaEnabled: Boolean(brand.bookingCaptchaEnabled) },
    save: saveBrandFields,
    onRestore: (previous) => {
      setBookingCaptchaEnabled(previous.bookingCaptchaEnabled);
    },
  });

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBookingCaptchaEnabled(Boolean(brand.bookingCaptchaEnabled));
  }, [brand.bookingCaptchaEnabled]);

  const summary = bookingCaptchaEnabled
    ? t("admin.settings.bookingProtection.enabledSummary")
    : t("admin.settings.bookingProtection.disabledSummary");

  return (
    <View
      style={[settingsStyles.secCard, { backgroundColor: cardBg, borderColor }]}
      testID="booking-protection-card"
    >
      <AccordionCardHeader
        icon="shield-checkmark-outline"
        title={t("admin.settings.bookingProtection.title")}
        subtitle={summary}
        expanded={expanded}
        onToggle={() => setExpanded((v) => !v)}
        primaryColor={primaryColor}
        mutedColor={mutedColor}
      />

      <AnimatedAccordion expanded={expanded}>
        <View style={[settingsStyles.secForm, { borderTopColor: borderColor }]}>
          <Pressable
            testID="booking-captcha-toggle"
            role="switch"
            aria-checked={bookingCaptchaEnabled}
            accessibilityLabel={t("admin.settings.bookingProtection.toggleLabel")}
            accessibilityState={{ checked: bookingCaptchaEnabled }}
            onPress={() => setBookingCaptchaEnabled((v) => !v)}
            style={[styles.toggleRow, { borderColor }]}
          >
            <View style={styles.toggleCopy}>
              <ThemedText style={styles.toggleTitle}>
                {t("admin.settings.bookingProtection.toggleTitle")}
              </ThemedText>
              <ThemedText style={[styles.toggleDescription, { color: mutedColor }]}>
                {t("admin.settings.bookingProtection.toggleDescription")}
              </ThemedText>
            </View>
            <ToggleSwitch
              checked={bookingCaptchaEnabled}
              onChange={setBookingCaptchaEnabled}
              primaryColor={primaryColor}
              borderColor={borderColor}
              decorative
            />
          </Pressable>

          <SaveStatus
            status={status}
            error={error}
            onRetry={retry}
            onUndo={undo}
            mutedColor={mutedColor}
          />
        </View>
      </AnimatedAccordion>
    </View>
  );
}
