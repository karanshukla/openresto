import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import { Icon } from "@/components/common/Icon";
import { useAppTheme } from "@/hooks/use-app-theme";
import { LOCATION_TABS, LOCATION_TAB_ICONS, type LocationTab } from "./locationTabs";
import { styles } from "./LocationTabBar.styles";

export function LocationTabBar({
  active,
  onSelect,
  problemTab,
}: {
  active: LocationTab;
  onSelect: (tab: LocationTab) => void;
  /** The tab holding the value that is pausing the form's save, if any. */
  problemTab: LocationTab | null;
}) {
  const { t } = useTranslation();
  const { colors, primaryColor } = useAppTheme();

  return (
    <View
      role="tablist"
      accessibilityLabel={t("admin.locations.tabs.label")}
      style={[styles.bar, { borderBottomColor: colors.border }]}
    >
      {LOCATION_TABS.map((tab) => {
        const selected = tab === active;
        const hasProblem = tab === problemTab;
        const label = t(`admin.locations.tabs.${tab}`);
        return (
          <Pressable
            key={tab}
            role="tab"
            aria-selected={selected}
            accessibilityLabel={
              hasProblem ? t("admin.locations.tabs.needsAttentionLabel", { tab: label }) : label
            }
            onPress={() => onSelect(tab)}
            testID={`location-tab-${tab}`}
            style={[styles.tab, selected && { borderBottomColor: primaryColor }]}
          >
            <Icon
              name={hasProblem ? "alert-circle-outline" : LOCATION_TAB_ICONS[tab]}
              size="md"
              color={hasProblem ? colors.warning : selected ? primaryColor : colors.muted}
            />
            <ThemedText style={[styles.label, { color: selected ? colors.text : colors.muted }]}>
              {label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}
