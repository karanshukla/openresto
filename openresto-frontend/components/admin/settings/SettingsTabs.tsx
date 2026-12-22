import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import { Icon, type IconName } from "@/components/common/Icon";
import { useAppTheme } from "@/hooks/use-app-theme";
import { segmentedControl } from "@/components/admin/segmentedControl.styles";
import { theme } from "@/theme/theme";
import { styles } from "./SettingsTabs.styles";

export interface SettingsTab<T extends string> {
  id: T;
  label: string;
  icon: IconName;
}

export function SettingsTabBar<T extends string>({
  label,
  tabs,
  active,
  onSelect,
  problemTab = null,
  testIDPrefix,
}: {
  label: string;
  tabs: SettingsTab<T>[];
  active: T;
  onSelect: (tab: T) => void;
  /** The tab holding a value that is pausing a save, if any. */
  problemTab?: T | null;
  testIDPrefix: string;
}) {
  const { t } = useTranslation();
  const { colors, primaryColor } = useAppTheme();

  return (
    <View
      role="tablist"
      accessibilityLabel={label}
      style={[segmentedControl.group, { borderColor: colors.border, backgroundColor: colors.card }]}
    >
      {tabs.map((tab) => {
        const selected = tab.id === active;
        const hasProblem = tab.id === problemTab;
        return (
          <Pressable
            key={tab.id}
            role="tab"
            aria-selected={selected}
            accessibilityLabel={
              hasProblem
                ? t("admin.locations.tabs.needsAttentionLabel", { tab: tab.label })
                : tab.label
            }
            onPress={() => onSelect(tab.id)}
            testID={`${testIDPrefix}-tab-${tab.id}`}
            style={[segmentedControl.segment, selected && { backgroundColor: primaryColor }]}
          >
            <Icon
              name={hasProblem ? "alert-circle-outline" : tab.icon}
              size={15}
              color={selected ? theme.colors.white : hasProblem ? colors.warning : colors.muted}
            />
            <ThemedText
              style={[
                segmentedControl.label,
                { color: selected ? theme.colors.white : colors.muted },
              ]}
            >
              {tab.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Hidden rather than unmounted when inactive, so a pending autosave or draft survives a switch. */
export function SettingsTabPanel({
  label,
  active,
  testID,
  children,
}: {
  label: string;
  active: boolean;
  testID: string;
  children: ReactNode;
}) {
  return (
    <View
      role="tabpanel"
      accessibilityLabel={label}
      testID={testID}
      style={[styles.panel, !active && styles.panelHidden]}
    >
      {children}
    </View>
  );
}
