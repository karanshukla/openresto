import { StorageService } from "@/services/storage";
import type { NeutralTone } from "@/theme/theme";

/**
 * The last brand's neutral tone, for whatever paints before `/api/brand` answers: the
 * loading screen, the root layout's module-load background and `public/theme-init.js`, which
 * reads this key directly and so has to change with it. A first visit has nothing stored and
 * paints warm.
 */
export const NEUTRAL_TONE_STORAGE_KEY = "openresto-neutral-tone";

export function readStoredNeutralTone(): NeutralTone {
  return StorageService.getItem(NEUTRAL_TONE_STORAGE_KEY) === "cool" ? "cool" : "warm";
}

export function storeNeutralTone(tone: NeutralTone) {
  StorageService.setItem(NEUTRAL_TONE_STORAGE_KEY, tone);
}

/**
 * The `<html>` class list for a scheme and tone. `global.css` switches its page, text and
 * scrollbar variables on `dark` and `neutral-cool`.
 */
export function documentThemeClass(scheme: "light" | "dark", tone: NeutralTone): string {
  return tone === "cool" ? `${scheme} neutral-cool` : scheme;
}
