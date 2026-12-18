/**
 * Design tokens for the OpenResto frontend.
 *
 * Canonical export is the single `theme` object (camelCase API):
 *   import { theme } from "@/theme/theme";
 *   theme.colors.primary, theme.spacing.md, theme.typography.h1, ...
 */
export const theme = {
  colors: {
    primary: "#c2562b",
    primaryDark: "#a94822",
    primaryLight: "#d46a3f",

    success: "#16a34a",
    error: "#dc2626",
    warning: "#f59e0b",
    info: "#3b82f6",

    white: "#ffffff",
    black: "#000000",

    // text through disabled (except overlay) are the warm neutrals, used only under the default
    // primary. Read them through getThemeColors / useAppTheme, never directly.
    text: {
      light: "#1b1815",
      dark: "#f6f2ec",
    },

    muted: {
      light: "#5b544e",
      dark: "#a8a095",
    },

    surface: {
      light: "#fcfbf9",
      dark: "#211d17",
    },

    // The recessed control surface a card sits its own controls on: time chips, map
    // links, icon buttons, and the surface a plain-text action takes while hovered.
    // Distinct from `input`, which is a field's fill.
    surfaceAlt: {
      light: "#ebe6de",
      dark: "#1c1813",
    },

    page: {
      light: "#f4f1ec",
      dark: "#16130f",
    },

    card: {
      light: "#fcfbf9",
      dark: "#211d17",
    },

    input: {
      light: "#f8f6f2",
      dark: "#211d17",
    },

    border: {
      light: "rgba(27,24,21,0.12)",
      dark: "rgba(246,242,236,0.16)",
    },

    // Opaque, and a step up in contrast from `border`: what a card outlines itself with
    // once it is expanded or otherwise the one the diner is acting on.
    borderStrong: {
      light: "#cfc7bc",
      dark: "#3d362d",
    },

    // The backdrop scrim behind modal sheets and centred dialogs so the foreground surface
    // stands out clearly against the page. Web sheet modals fade the scrim in place while
    // sliding the sheet independently; native bottom sheets use gorhom's BottomSheetBackdrop.
    overlay: {
      light: "rgba(0,0,0,0.45)",
      dark: "rgba(0,0,0,0.65)",
    },

    disabled: {
      light: "#d8d2c9",
      dark: "#2e2922",
    },
  },

  status: {
    arrived: {
      bg: { light: "#dcfce7", dark: "#14532d22" },
      text: "#15803d",
    },
    seated: {
      bg: { light: "rgba(10,126,164,0.1)", dark: "rgba(10,126,164,0.15)" },
      text: "#0a7ea4",
    },
    upcoming: {
      bg: { light: "#fef9c3", dark: "#854d0e22" },
      text: "#854d0e",
    },
    scheduled: {
      bg: { light: "#f1f5f9", dark: "#1e2934" },
      text: "#475569",
    },
    completed: {
      bg: { light: "#f1f5f9", dark: "#1a1c1e" },
      text: "#475569",
    },
    cancelled: {
      bg: { light: "rgba(220,38,38,0.1)", dark: "rgba(220,38,38,0.15)" },
      text: "#dc2626",
    },
    // A party that should be here and isn't checked in: orange, so it stands out from the
    // yellow of one merely arriving soon.
    due: {
      bg: { light: "#ffedd5", dark: "#9a341233" },
      text: { light: "#9a3412", dark: "#fdba74" },
    },
    // Rose rather than the cancelled red: both end a booking, but the two sit side by side in
    // the status tabs and mean different things.
    noShow: {
      bg: { light: "#fce7f3", dark: "#9d174d33" },
      text: { light: "#be185d", dark: "#f9a8d4" },
    },
    // A past sitting nobody recorded, in the Past tab's violet, so it doesn't read as finished.
    unmarked: {
      bg: { light: "#ede9fe", dark: "#5b21b633" },
      text: { light: "#6d28d9", dark: "#c4b5fd" },
    },
    past: {
      bg: { light: "#f1f5f9", dark: "#1a1c1e" },
      text: { light: "#475569", dark: "#94a3b8" },
    },
  },

  // The host view's tiles. Each state pairs a text colour that clears 4.5:1 on its own fill,
  // in both themes, so the label stays readable on the tint rather than relying on hue alone.
  floor: {
    free: {
      bg: { light: "#dcfce7", dark: "rgba(34,197,94,0.14)" },
      text: { light: "#15803d", dark: "#4ade80" },
    },
    bookedSoon: {
      bg: { light: "#fef9c3", dark: "rgba(234,179,8,0.14)" },
      text: { light: "#854d0e", dark: "#facc15" },
    },
    seated: {
      bg: { light: "#e0f2fe", dark: "rgba(56,189,248,0.14)" },
      text: { light: "#075985", dark: "#7dd3fc" },
    },
    overdue: {
      bg: { light: "#ffedd5", dark: "rgba(249,115,22,0.16)" },
      text: { light: "#9a3412", dark: "#fdba74" },
    },
  },

  badge: {
    active: {
      bg: "#dcfce7",
      text: "#15803d",
    },
  },

  spacing: {
    xxs: 6,
    xs: 4,
    sm: 8,
    xsm: 10,
    md: 12,
    lg: 16,
    xl: 20,
    xxl: 24,
    xxxl: 32,
  },

  // Button dimensions, keyed by size only — visual treatment is the `variant` axis
  // on <Button>, kept deliberately separate so "large" and "primary" can vary freely.
  buttonSizes: {
    lg: {
      paddingVertical: 14,
      paddingHorizontal: 20,
      minHeight: 48,
    },
    md: {
      paddingVertical: 12,
      paddingHorizontal: 16,
      minHeight: 44,
    },
    sm: {
      paddingVertical: 8,
      paddingHorizontal: 14,
      minHeight: 36,
    },
    icon: {
      padding: 10,
      minHeight: 44,
      minWidth: 44,
    },
  },

  iconSizes: {
    xs: 12,
    sm: 14,
    md: 16,
    lg: 18,
    xl: 20,
    xxl: 24,
  },

  // WCAG 2.1 AA target sizes. 2.5.5 asks for 44x44; 2.5.8 (AA) sets the floor at 24x24.
  // Visually small controls keep their compact chrome and reach 44 via hitSlop instead.
  a11y: {
    minTouchTarget: 44,
    minTouchTargetCompact: 24,
  },

  borderRadius: {
    xs: 4,
    sm: 6,
    md: 8,
    lg: 10,
    xl: 12,
    card: 14,
    modal: 16,
    full: 9999,
  },

  formSizes: {
    inputHeight: 44,
    inputSmHeight: 36,
    inputBorderRadius: 8,
    inputPaddingH: 12,
    inputFontSize: 15,
  },

  typography: {
    pageTitle: {
      fontSize: 32,
      fontWeight: "800" as const,
      letterSpacing: -0.6,
    },
    h1: {
      fontSize: 26,
      fontWeight: "800" as const,
      lineHeight: 32,
      letterSpacing: -0.5,
    },
    h2: {
      fontSize: 22,
      fontWeight: "700" as const,
      lineHeight: 28,
      letterSpacing: -0.3,
    },
    h3: {
      fontSize: 18,
      fontWeight: "700" as const,
      lineHeight: 24,
    },
    body: {
      fontSize: 15,
      fontWeight: "400" as const,
      lineHeight: 22,
    },
    bodyBold: {
      fontSize: 15,
      fontWeight: "600" as const,
      lineHeight: 22,
    },
    label: {
      fontSize: 13,
      fontWeight: "600" as const,
      lineHeight: 18,
    },
    labelSmall: {
      fontSize: 11,
      fontWeight: "600" as const,
      lineHeight: 16,
      letterSpacing: 0.4,
    },
    caption: {
      fontSize: 12,
      fontWeight: "400" as const,
      lineHeight: 16,
    },
    captionSmall: {
      fontSize: 11,
      fontWeight: "400" as const,
      lineHeight: 14,
    },
  },

  shadows: {
    sm: {
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.04,
      shadowRadius: 4,
      elevation: 1,
    },
    md: {
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.06,
      shadowRadius: 8,
      elevation: 2,
    },
    lg: {
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.1,
      shadowRadius: 12,
      elevation: 4,
    },
    popup: {
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.2,
      shadowRadius: 24,
      elevation: 10,
    },
    sheet: {
      shadowColor: "#000",
      shadowOffset: { width: 0, height: -6 },
      shadowOpacity: 0.24,
      shadowRadius: 20,
      elevation: 16,
    },
  },
} as const;

export type ThemeColors = ReturnType<typeof getThemeColors>;

export type NeutralTone = "warm" | "cool";

type NeutralKey =
  | "text"
  | "muted"
  | "surface"
  | "surfaceAlt"
  | "page"
  | "card"
  | "input"
  | "border"
  | "borderStrong"
  | "disabled";

type Neutrals = { [K in NeutralKey]: { light: string; dark: string } };

/**
 * The cool greys a custom-branded site sits on. The warm set in `theme.colors` matches the
 * default terracotta and get.openres.to; under any other brand colour it reads as beige.
 */
const coolNeutrals: Neutrals = {
  text: { light: "#000000", dark: "#ffffff" },
  muted: { light: "#4b5563", dark: "#9ca3af" },
  surface: { light: "#ffffff", dark: "#1e2022" },
  surfaceAlt: { light: "#eef0f3", dark: "#1b1e23" },
  page: { light: "#f2f3f5", dark: "#111214" },
  card: { light: "#ffffff", dark: "#1e2022" },
  input: { light: "#f9fafb", dark: "#1e2022" },
  border: { light: "rgba(0,0,0,0.12)", dark: "rgba(255,255,255,0.16)" },
  borderStrong: { light: "#c9cfd8", dark: "#383d47" },
  disabled: { light: "#d1d5db", dark: "#2a2d31" },
};

/**
 * Warm neutrals belong to the out-of-the-box terracotta only; any brand colour of its own gets
 * the cool greys.
 *
 * @see [theme.test.ts](../tests/theme/theme.test.ts) — pins the default primary (in any case)
 * to warm and a custom primary to cool.
 */
export function neutralToneFor(primaryColor: string | undefined): NeutralTone {
  return !primaryColor || primaryColor.toLowerCase() === theme.colors.primary ? "warm" : "cool";
}

export const getThemeColors = (isDark: boolean, tone: NeutralTone) => {
  const n: Neutrals = tone === "cool" ? coolNeutrals : theme.colors;
  const pick = (c: { light: string; dark: string }) => (isDark ? c.dark : c.light);
  return {
    text: pick(n.text),
    muted: pick(n.muted),
    surface: pick(n.surface),
    surfaceAlt: pick(n.surfaceAlt),
    page: pick(n.page),
    card: pick(n.card),
    input: pick(n.input),
    border: pick(n.border),
    borderStrong: pick(n.borderStrong),
    overlay: pick(theme.colors.overlay),
    disabled: pick(n.disabled),
    success: theme.colors.success,
    error: theme.colors.error,
    warning: theme.colors.warning,
    info: theme.colors.info,
  };
};
