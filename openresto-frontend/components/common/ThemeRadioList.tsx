import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/themed-text";
import { Icon } from "@/components/common/Icon";
import { useTheme } from "@/context/ThemeContext";
import { useAppTheme } from "@/hooks/use-app-theme";
import { useThemeOptions } from "@/hooks/use-theme-options";
import { styles } from "./ThemeRadioList.styles";

/**
 * System, Light and Dark as radio rows. Shared by the web overflow menu and the native guest
 * settings, which both show it inside a dialog.
 */
export function ThemeRadioList({ onSelect }: { onSelect?: () => void }) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const { preference, setPreference } = useTheme();
  const options = useThemeOptions();

  return (
    <View
      style={styles.list}
      role="radiogroup"
      accessibilityLabel={t("common.guestSettings.appearance")}
      testID="theme-radiogroup"
    >
      {options.map(({ value, label }) => {
        const checked = value === preference;
        return (
          <Pressable
            key={value}
            onPress={() => {
              setPreference(value);
              onSelect?.();
            }}
            accessibilityRole="radio"
            accessibilityLabel={label}
            accessibilityState={{ checked }}
            style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
              styles.row,
              (hovered || pressed) && { backgroundColor: colors.input },
            ]}
          >
            <ThemedText style={styles.rowText}>{label}</ThemedText>
            {checked && <Icon name="checkmark" size="md" color={colors.muted} />}
          </Pressable>
        );
      })}
    </View>
  );
}
