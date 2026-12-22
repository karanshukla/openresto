import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import { Icon } from "@/components/common/Icon";
import type { RestaurantDto } from "@/api/restaurants";
import { segmentedControl } from "@/components/admin/segmentedControl.styles";
import { styles } from "./bookings.styles";

export type BookingsViewMode = "timetable" | "service" | "list";

const VIEW_MODES = [
  { key: "timetable", icon: "grid-outline" },
  { key: "service", icon: "restaurant-outline" },
  { key: "list", icon: "list-outline" },
] as const;

export function BookingsToolbar({
  restaurants,
  selectedRestaurantId,
  viewMode,
  isWide,
  borderColor,
  cardBg,
  mutedColor,
  primaryColor,
  onSelectRestaurant,
  onSelectViewMode,
  children,
}: {
  restaurants: RestaurantDto[];
  selectedRestaurantId: number | null;
  viewMode: BookingsViewMode;
  isWide: boolean;
  borderColor: string;
  cardBg: string;
  mutedColor: string;
  primaryColor: string;
  onSelectRestaurant: (id: number) => void;
  onSelectViewMode: (mode: BookingsViewMode) => void;
  /** The current view's own filter, on the row after the view switch. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.filterBar} testID="bookings-toolbar">
      {restaurants.length > 1 && (
        <View style={styles.locationChips}>
          {restaurants.map((r) => (
            <Pressable
              key={r.id}
              style={[
                styles.chip,
                { borderColor },
                r.id === selectedRestaurantId && {
                  backgroundColor: primaryColor,
                  borderColor: primaryColor,
                },
              ]}
              onPress={() => onSelectRestaurant(r.id)}
            >
              <ThemedText
                style={
                  r.id === selectedRestaurantId
                    ? styles.chipTextActive
                    : [styles.chipText, { color: mutedColor }]
                }
              >
                {r.name}
              </ThemedText>
            </Pressable>
          ))}
        </View>
      )}

      <View style={styles.viewControls}>
        <View style={[segmentedControl.group, { borderColor, backgroundColor: cardBg }]}>
          {VIEW_MODES.map(({ key, icon }) => (
            <Pressable
              key={key}
              testID={`view-toggle-${key}`}
              style={[
                segmentedControl.segment,
                viewMode === key && { backgroundColor: primaryColor },
              ]}
              onPress={() => onSelectViewMode(key)}
              accessibilityRole="radio"
              accessibilityLabel={t(`admin.bookings.viewToggle.${key}Label`)}
              accessibilityState={{ checked: viewMode === key }}
            >
              <Icon name={icon} size={15} color={viewMode === key ? "#fff" : mutedColor} />
              {isWide && (
                <ThemedText
                  style={[
                    segmentedControl.label,
                    { color: viewMode === key ? "#fff" : mutedColor },
                  ]}
                >
                  {t(`admin.bookings.viewToggle.${key}`)}
                </ThemedText>
              )}
            </Pressable>
          ))}
        </View>
        {children}
      </View>
    </View>
  );
}
