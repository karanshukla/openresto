import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Button from "@/components/common/Button";
import { Icon } from "@/components/common/Icon";
import { styles } from "@/styles/admin/tonight.styles";

export function TonightPickBanner({
  name,
  seats,
  primaryColor,
  cardBg,
  mutedColor,
  onCancel,
}: {
  name: string;
  seats: number;
  primaryColor: string;
  cardBg: string;
  mutedColor: string;
  onCancel: () => void;
}) {
  const { t } = useTranslation();

  return (
    <View
      testID="pick-banner"
      role="status"
      accessibilityLiveRegion="polite"
      style={[styles.pickBanner, { borderColor: primaryColor, backgroundColor: cardBg }]}
    >
      <Icon name="grid-outline" size="lg" color={primaryColor} />
      <View style={styles.pickText}>
        <ThemedText style={styles.pickTitle}>
          {t("admin.tonight.pick.title", {
            name,
            guests: t("admin.tonight.party.guests", { count: seats }),
          })}
        </ThemedText>
        <ThemedText style={[styles.pickHint, { color: mutedColor }]}>
          {t("admin.tonight.pick.hint")}
        </ThemedText>
      </View>
      <Button size="md" variant="secondary" tone="neutral" onPress={onCancel} testID="pick-cancel">
        {t("admin.tonight.pick.cancel")}
      </Button>
    </View>
  );
}
