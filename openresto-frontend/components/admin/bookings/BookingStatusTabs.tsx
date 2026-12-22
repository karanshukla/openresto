import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import { theme } from "@/theme/theme";
import type { BookingStatusFilter } from "@/api/admin";
import { segmentedControl } from "@/components/admin/segmentedControl.styles";

/**
 * Which set of bookings the list shows. Only the list has one, since the grid fetch ignores it, so
 * it follows the view switch on its row: appearing there moves nothing already on screen.
 */
export function BookingStatusTabs({
  value,
  onChange,
  borderColor,
  cardBg,
  mutedColor,
  primaryColor,
}: {
  value: BookingStatusFilter;
  onChange: (value: BookingStatusFilter) => void;
  borderColor: string;
  cardBg: string;
  mutedColor: string;
  primaryColor: string;
}) {
  const { t } = useTranslation();

  return (
    <View style={[segmentedControl.group, { borderColor, backgroundColor: cardBg }]}>
      {(
        [
          { key: "active", label: t("admin.bookings.tabs.active"), color: primaryColor },
          { key: "past", label: t("admin.bookings.tabs.past"), color: "#7c3aed" },
          {
            key: "noshow",
            label: t("admin.bookings.tabs.noShow"),
            color: theme.status.noShow.text.light,
          },
          {
            key: "cancelled",
            label: t("admin.bookings.tabs.cancelled"),
            color: theme.status.cancelled.text,
          },
        ] as const
      ).map(({ key, label, color }) => (
        <Pressable
          key={key}
          testID={`status-tab-${key}`}
          style={[segmentedControl.segment, value === key && { backgroundColor: color }]}
          onPress={() => onChange(key)}
          accessibilityRole="radio"
          accessibilityLabel={t("admin.bookings.tabs.showLabel", { tab: label.toLowerCase() })}
          accessibilityState={{ checked: value === key }}
        >
          <ThemedText
            style={[segmentedControl.label, { color: value === key ? "#fff" : mutedColor }]}
          >
            {label}
          </ThemedText>
        </Pressable>
      ))}
    </View>
  );
}
