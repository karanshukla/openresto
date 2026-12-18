import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import HorizontalScroller from "@/components/common/HorizontalScroller";
import { hexToRgba } from "@/utils/colors";
import { styles } from "./notifications.styles";

export function NotificationsFilterBar({
  restaurants,
  selectedRestaurantId,
  onSelectRestaurant,
  typeFilters,
  selectedType,
  onSelectType,
  unreadOnly,
  onToggleUnreadOnly,
  borderColor,
  mutedColor,
  primaryColor,
}: {
  restaurants: { id: number; name: string }[];
  selectedRestaurantId: number | null;
  onSelectRestaurant: (id: number | null) => void;
  typeFilters: { value: string; label: string }[];
  selectedType: string;
  onSelectType: (value: string) => void;
  unreadOnly: boolean;
  onToggleUnreadOnly: () => void;
  borderColor: string;
  mutedColor: string;
  primaryColor: string;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.filtersSection}>
      <HorizontalScroller
        label={t("admin.notifications.locationsScrollerLabel")}
        style={styles.pillScrollerWrap}
        contentContainerStyle={[styles.pillRow, styles.pillScroller]}
      >
        {[{ id: null, name: t("admin.notifications.allLocations") }, ...restaurants].map((r) => {
          const active =
            r.id === null ? selectedRestaurantId === null : selectedRestaurantId === r.id;
          return (
            <Pressable
              key={r.id ?? "all"}
              onPress={() => onSelectRestaurant(r.id)}
              accessibilityRole="radio"
              accessibilityLabel={r.name}
              accessibilityState={{ checked: active }}
              style={[
                styles.pill,
                active
                  ? { backgroundColor: primaryColor, borderColor: primaryColor }
                  : { backgroundColor: "transparent", borderColor },
              ]}
            >
              <ThemedText style={[styles.pillText, { color: active ? "#fff" : mutedColor }]}>
                {r.name}
              </ThemedText>
            </Pressable>
          );
        })}
      </HorizontalScroller>

      <View style={styles.pillRow2}>
        <HorizontalScroller
          label={t("admin.notifications.typesScrollerLabel")}
          style={styles.pillScrollerWrap}
          contentContainerStyle={[styles.pillRow, styles.pillScroller]}
        >
          {typeFilters.map((f) => {
            const active = selectedType === f.value;
            return (
              <Pressable
                key={f.value}
                onPress={() => onSelectType(f.value)}
                accessibilityRole="radio"
                accessibilityLabel={f.label}
                accessibilityState={{ checked: active }}
                style={[
                  styles.pill,
                  active
                    ? {
                        backgroundColor: hexToRgba(primaryColor, 0.12),
                        borderColor: primaryColor,
                      }
                    : { backgroundColor: "transparent", borderColor },
                ]}
              >
                <ThemedText
                  style={[styles.pillText, { color: active ? primaryColor : mutedColor }]}
                >
                  {f.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </HorizontalScroller>

        <Pressable
          onPress={onToggleUnreadOnly}
          role="switch"
          aria-checked={unreadOnly}
          accessibilityLabel={t("admin.notifications.unreadOnlyLabel")}
          accessibilityState={{ checked: unreadOnly }}
          style={[
            styles.pill,
            styles.pillRow,
            { gap: 5 },
            unreadOnly
              ? { backgroundColor: hexToRgba(primaryColor, 0.12), borderColor: primaryColor }
              : { backgroundColor: "transparent", borderColor },
          ]}
        >
          <View
            style={[styles.unreadDot, { backgroundColor: unreadOnly ? primaryColor : mutedColor }]}
          />
          <ThemedText style={[styles.pillText, { color: unreadOnly ? primaryColor : mutedColor }]}>
            {t("admin.notifications.filterUnread")}
          </ThemedText>
        </Pressable>
      </View>
    </View>
  );
}
