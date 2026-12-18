import { useColorScheme } from "@/hooks/use-color-scheme";
import { getThemeColors, neutralToneFor, theme } from "@/theme/theme";
import { useBrand } from "@/context/BrandContext";
import { useMemo } from "react";

export function useAppTheme() {
  const brand = useBrand();
  const colorScheme = useColorScheme();
  const isDark = colorScheme === "dark";
  const tone = neutralToneFor(brand.primaryColor);

  const colors = useMemo(() => getThemeColors(isDark, tone), [isDark, tone]);

  const primaryColor = brand.primaryColor || theme.colors.primary;

  return { brand, isDark, colors, primaryColor };
}
