import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import Select from "@/components/common/Select";
import { Icon } from "@/components/common/Icon";
import { useAppTheme } from "@/hooks/use-app-theme";
import { GridField } from "./GridField";
import { SettingsCard } from "./SettingsCard";
import { TIMEZONE_OPTIONS } from "./restaurantInfoHelpers";
import { styles } from "./RestaurantInfoForm.styles";

/**
 * What changing a location's timezone does to the bookings it already holds.
 *
 * Every sitting is stored in UTC, so the booking does not move: the guest is still expected at
 * the same real moment. What moves is the wall-clock time that moment reads as, which is the
 * time the confirmation email told them. Nothing re-sends, and the schedule-conflict read does
 * not catch it either, because the sitting usually still lands inside the new local window.
 *
 * Deliberately a warning and not a gate or a rebase. Silently rewriting confirmed bookings as a
 * side effect of a settings edit is the failure mode this whole area exists to avoid.
 *
 * @see [RestaurantInfoForm.test.tsx](../../../tests/components/admin/settings/RestaurantInfoForm.test.tsx)
 * — pins that it stays out of the way until the location actually holds bookings.
 */
function TimezoneRebaseWarning({
  upcomingBookingsCount,
  warningColor,
}: {
  upcomingBookingsCount: number;
  warningColor: string;
}) {
  const { t } = useTranslation();
  if (upcomingBookingsCount <= 0) return null;

  return (
    <View testID="timezone-rebase-warning" style={styles.fieldWarning}>
      <Icon name="alert-circle-outline" size="sm" color={warningColor} />
      <ThemedText style={[styles.fieldHint, styles.fieldWarningText, { color: warningColor }]}>
        {t("admin.settings.restaurantInfo.timezoneRebaseWarning", {
          bookings: t("admin.settings.restaurantInfo.upcomingBookingsCount", {
            count: upcomingBookingsCount,
          }),
        })}
      </ThemedText>
    </View>
  );
}

export function TimezoneSection({
  timezone,
  onChangeTimezone,
  upcomingBookingsCount,
}: {
  timezone: string;
  onChangeTimezone: (value: string) => void;
  upcomingBookingsCount: number;
}) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const label = t("admin.settings.restaurantInfo.timezoneLabel");

  return (
    <SettingsCard
      icon="globe-outline"
      title={label}
      subtitle={timezone.replace(/_/g, " ")}
      storageKey="locations:timezone:expanded"
    >
      <View style={styles.fieldGrid}>
        <GridField label={label} hint={t("admin.settings.restaurantInfo.timezoneHint")}>
          <Select
            accessibilityLabel={label}
            options={TIMEZONE_OPTIONS}
            selectedValue={timezone}
            onSelect={(value) => onChangeTimezone(String(value))}
          />
        </GridField>
      </View>
      <TimezoneRebaseWarning
        upcomingBookingsCount={upcomingBookingsCount}
        warningColor={colors.warning}
      />
    </SettingsCard>
  );
}
