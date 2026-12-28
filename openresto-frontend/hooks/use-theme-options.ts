import { useTranslation } from "react-i18next";
import type { ThemePreference } from "@/context/ThemeContext";

/** The three theme picks with their labels, for every control that offers them. */
export function useThemeOptions(): { value: ThemePreference; label: string }[] {
  const { t } = useTranslation();
  return [
    { value: "system", label: t("common.guestSettings.themeSystem") },
    { value: "light", label: t("common.guestSettings.themeLight") },
    { value: "dark", label: t("common.guestSettings.themeDark") },
  ];
}
