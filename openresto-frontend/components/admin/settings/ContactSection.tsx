import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Input from "@/components/common/Input";
import { AnimatedAccordion } from "@/components/common/AnimatedAccordion";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { AccordionCardHeader } from "./AccordionCardHeader";
import { MAX_EMAIL_LENGTH, MAX_PHONE_LENGTH } from "./restaurantInfoHelpers";
import { styles as sharedStyles } from "./settings.styles";
import { styles } from "./RestaurantInfoForm.styles";

export function ContactSection({
  phoneNumber,
  emailAddress,
  onChangePhoneNumber,
  onChangeEmailAddress,
  cardBg,
  borderColor,
  primaryColor,
  mutedColor,
}: {
  phoneNumber: string;
  emailAddress: string;
  onChangePhoneNumber: (value: string) => void;
  onChangeEmailAddress: (value: string) => void;
  cardBg: string;
  borderColor: string;
  primaryColor: string;
  mutedColor: string;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = usePersistedState("locations:contact:expanded", true);

  const subtitle =
    [phoneNumber.trim(), emailAddress.trim()].filter(Boolean).join(" · ") ||
    t("admin.settings.restaurantInfo.contactUsesBrandWide");

  return (
    <View style={[sharedStyles.secCard, { backgroundColor: cardBg, borderColor }]}>
      <AccordionCardHeader
        icon="call-outline"
        title={t("admin.settings.restaurantInfo.contactTitle")}
        subtitle={subtitle}
        expanded={expanded}
        onToggle={() => setExpanded((v) => !v)}
        primaryColor={primaryColor}
        mutedColor={mutedColor}
      />
      <AnimatedAccordion expanded={expanded}>
        <View style={[sharedStyles.secForm, { borderTopColor: borderColor }]}>
          <View style={styles.fieldGrid}>
            <View style={styles.gridField}>
              <ThemedText style={[sharedStyles.fieldLabel, { color: mutedColor }]}>
                {t("admin.settings.restaurantInfo.phoneLabel")}
              </ThemedText>
              <Input
                value={phoneNumber}
                onChangeText={onChangePhoneNumber}
                placeholder={t("admin.settings.restaurantInfo.phonePlaceholder")}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="phone-pad"
                maxLength={MAX_PHONE_LENGTH}
              />
            </View>
            <View style={styles.gridField}>
              <ThemedText style={[sharedStyles.fieldLabel, { color: mutedColor }]}>
                {t("admin.settings.restaurantInfo.emailLabel")}
              </ThemedText>
              <Input
                value={emailAddress}
                onChangeText={onChangeEmailAddress}
                placeholder={t("admin.settings.restaurantInfo.emailPlaceholder")}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                maxLength={MAX_EMAIL_LENGTH}
              />
            </View>
          </View>
          <ThemedText style={[styles.contactHint, { color: mutedColor }]}>
            {t("admin.settings.restaurantInfo.contactHint")}
          </ThemedText>
        </View>
      </AnimatedAccordion>
    </View>
  );
}
