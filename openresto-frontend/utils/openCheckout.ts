import { Platform } from "react-native";
import { openExternal } from "@/utils/openExternal";

/**
 * Sends the guest to Stripe Checkout. On the website it replaces the page, since Stripe brings
 * them back to the booking's confirmation link; in the native app it opens the browser.
 *
 * @see [openCheckout.test.ts](../tests/utils/openCheckout.test.ts) — pins the same-tab
 * navigation on web and the browser hand-off on native.
 */
export function openCheckout(url: string): void {
  if (Platform.OS === "web") {
    window.location.assign(url);
    return;
  }
  openExternal(url);
}
