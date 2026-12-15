import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Input from "@/components/common/Input";
import { AnimatedAccordion } from "@/components/common/AnimatedAccordion";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { AccordionCardHeader } from "./AccordionCardHeader";
import { styles as sharedStyles } from "./settings.styles";
import { styles } from "./RestaurantInfoForm.styles";

export function BasicInfoSection({
  name,
  address,
  description,
  onChangeName,
  onChangeAddress,
  onChangeDescription,
  cardBg,
  borderColor,
  primaryColor,
  mutedColor,
}: {
  name: string;
  address: string;
  description: string;
  onChangeName: (value: string) => void;
  onChangeAddress: (value: string) => void;
  onChangeDescription: (value: string) => void;
  cardBg: string;
  borderColor: string;
  primaryColor: string;
  mutedColor: string;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = usePersistedState("locations:basicInfo:expanded", true);

  const subtitle = [
    name.trim() || t("admin.settings.restaurantInfo.untitledLocation"),
    address.trim(),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <View style={[sharedStyles.secCard, { backgroundColor: cardBg, borderColor }]}>
      <AccordionCardHeader
        icon="storefront-outline"
        title={t("admin.settings.restaurantInfo.basicInfoTitle")}
        subtitle={subtitle}
        expanded={expanded}
        onToggle={() => setExpanded((v) => !v)}
        primaryColor={primaryColor}
        mutedColor={mutedColor}
      />
      <AnimatedAccordion expanded={expanded}>
        <View style={[sharedStyles.secForm, { borderTopColor: borderColor }]}>
          <View style={styles.field}>
            <ThemedText style={[sharedStyles.fieldLabel, { color: mutedColor }]}>
              {t("admin.settings.restaurantInfo.nameLabel")}
            </ThemedText>
            <Input
              value={name}
              onChangeText={onChangeName}
              placeholder={t("admin.settings.restaurantInfo.namePlaceholder")}
            />
          </View>

          <View style={styles.field}>
            <ThemedText style={[sharedStyles.fieldLabel, { color: mutedColor }]}>
              {t("admin.settings.restaurantInfo.addressLabel")}
            </ThemedText>
            <Input
              value={address}
              onChangeText={onChangeAddress}
              placeholder={t("admin.settings.restaurantInfo.addressPlaceholder")}
            />
          </View>

          <View style={styles.field}>
            <ThemedText style={[sharedStyles.fieldLabel, { color: mutedColor }]}>
              {t("admin.settings.restaurantInfo.descriptionLabel")}
            </ThemedText>
            <Input
              value={description}
              onChangeText={onChangeDescription}
              placeholder={t("admin.settings.restaurantInfo.descriptionPlaceholder")}
              multiline
              numberOfLines={4}
              style={styles.descriptionInput}
            />
            <ThemedText style={[styles.fieldHint, { color: mutedColor }]}>
              {t("admin.settings.restaurantInfo.descriptionHint")}
            </ThemedText>
          </View>
        </View>
      </AnimatedAccordion>
    </View>
  );
}
