import { useTranslation } from "react-i18next";
import Select from "@/components/common/Select";
import { useTheme, type ThemePreference } from "@/context/ThemeContext";
import { useThemeOptions } from "@/hooks/use-theme-options";

/** The admin's theme picker. The guest surfaces use `ThemeRadioList` inside a dialog instead. */
export default function ThemeSwitcher() {
  const { t } = useTranslation();
  const { preference, setPreference } = useTheme();
  const options = useThemeOptions();

  return (
    <Select
      icon="contrast-outline"
      options={options}
      selectedValue={preference}
      onSelect={(value) => setPreference(value as ThemePreference)}
      accessibilityLabel={t("common.guestSettings.appearance")}
    />
  );
}
