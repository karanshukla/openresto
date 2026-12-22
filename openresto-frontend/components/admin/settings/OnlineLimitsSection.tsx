import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Input from "@/components/common/Input";
import { useAppTheme } from "@/hooks/use-app-theme";
import { GridField } from "./GridField";
import { SettingsCard } from "./SettingsCard";
import { styles } from "./RestaurantInfoForm.styles";

/** The limits only a guest booking online meets; staff bookings and the waitlist are exempt. */
export function OnlineLimitsSection({
  maxDaysAheadText,
  onChangeMaxDaysAhead,
  minNoticeText,
  onChangeMinNotice,
  minPartyText,
  onChangeMinParty,
  maxPartyText,
  onChangeMaxParty,
  maxCoversText,
  onChangeMaxCovers,
  bookingSlotIntervalMinutes,
}: {
  maxDaysAheadText: string;
  onChangeMaxDaysAhead: (value: string) => void;
  minNoticeText: string;
  onChangeMinNotice: (value: string) => void;
  minPartyText: string;
  onChangeMinParty: (value: string) => void;
  maxPartyText: string;
  onChangeMaxParty: (value: string) => void;
  maxCoversText: string;
  onChangeMaxCovers: (value: string) => void;
  bookingSlotIntervalMinutes: number;
}) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();

  return (
    <SettingsCard
      icon="funnel-outline"
      title={t("admin.settings.restaurantInfo.onlineGroupTitle")}
      subtitle={t("admin.settings.restaurantInfo.onlineGroupHint")}
      storageKey="locations:onlineLimits:expanded"
    >
      <View style={styles.fieldGrid}>
        <GridField
          label={t("admin.settings.restaurantInfo.horizonLabel")}
          hint={t("admin.settings.restaurantInfo.horizonHint")}
        >
          <Input
            testID="max-days-ahead-input"
            accessibilityLabel={t("admin.settings.restaurantInfo.horizonLabel")}
            value={maxDaysAheadText}
            onChangeText={onChangeMaxDaysAhead}
            keyboardType="number-pad"
            placeholder={t("admin.settings.restaurantInfo.horizonPlaceholder")}
          />
        </GridField>
        <GridField
          label={t("admin.settings.restaurantInfo.noticeLabel")}
          hint={t("admin.settings.restaurantInfo.noticeHint")}
        >
          <Input
            testID="min-notice-input"
            accessibilityLabel={t("admin.settings.restaurantInfo.noticeLabel")}
            value={minNoticeText}
            onChangeText={onChangeMinNotice}
            keyboardType="number-pad"
            placeholder={t("admin.settings.restaurantInfo.noticePlaceholder")}
          />
        </GridField>
        <GridField
          label={t("admin.settings.restaurantInfo.onlinePartyLabel")}
          hint={t("admin.settings.restaurantInfo.onlinePartyHint")}
        >
          <View style={styles.limitPair}>
            <View style={styles.limitPairInput}>
              <Input
                testID="min-party-input"
                accessibilityLabel={t("admin.settings.restaurantInfo.onlinePartyMinLabel")}
                value={minPartyText}
                onChangeText={onChangeMinParty}
                keyboardType="number-pad"
                placeholder={t("admin.settings.restaurantInfo.onlinePartyMinPlaceholder")}
              />
            </View>
            <ThemedText style={{ color: colors.muted }}>–</ThemedText>
            <View style={styles.limitPairInput}>
              <Input
                testID="max-party-input"
                accessibilityLabel={t("admin.settings.restaurantInfo.onlinePartyMaxLabel")}
                value={maxPartyText}
                onChangeText={onChangeMaxParty}
                keyboardType="number-pad"
                placeholder={t("admin.settings.restaurantInfo.onlinePartyMaxPlaceholder")}
              />
            </View>
          </View>
        </GridField>
        <GridField
          label={t("admin.settings.restaurantInfo.maxCoversLabel")}
          hint={t("admin.settings.restaurantInfo.maxCoversHint", {
            minutes: bookingSlotIntervalMinutes,
          })}
        >
          <Input
            testID="max-covers-input"
            accessibilityLabel={t("admin.settings.restaurantInfo.maxCoversLabel")}
            value={maxCoversText}
            onChangeText={onChangeMaxCovers}
            keyboardType="number-pad"
            placeholder={t("admin.settings.restaurantInfo.maxCoversPlaceholder")}
          />
        </GridField>
      </View>
    </SettingsCard>
  );
}
