import { useEffect, useRef, type ComponentRef } from "react";
import { Platform, View } from "react-native";
import { useTranslation } from "react-i18next";
import { buildUrl } from "@/api/client";
import { useAppTheme } from "@/hooks/use-app-theme";
import { styles } from "./BookingCaptcha.styles";

/**
 * Our copy of the solver `cap-widget` would otherwise fetch from a public CDN, so a guest's browser
 * only ever talks to this site.
 *
 * @see [BookingCaptcha.test.tsx](../../tests/components/booking/BookingCaptcha.test.tsx) — pins
 * that the copy is the version the installed widget expects.
 */
export const CAP_WASM_URL = "/cap/cap_wasm-0.0.8.wasm";

export interface BookingCaptchaProps {
  /** Called with the single-use Cap verification token on solve, or null on reset/error. */
  onTokenChange: (token: string | null) => void;
  /** Incrementing this resets the widget so the guest can solve a fresh challenge. */
  resetKey: number;
}

export interface CapWidgetElement extends HTMLElement {
  reset?: () => void;
}

export function mountCapWidget(
  host: HTMLElement,
  options: {
    apiEndpoint: string;
    theme: "light" | "dark";
    lang: string;
    onTokenChange: (token: string | null) => void;
  }
): { widget: CapWidgetElement; cleanup: () => void } {
  const widget = document.createElement("cap-widget") as CapWidgetElement;
  widget.setAttribute("data-cap-api-endpoint", options.apiEndpoint);
  widget.setAttribute("data-cap-theme", options.theme);
  widget.setAttribute("data-cap-lang", options.lang);

  const handleSolve = (event: Event) => {
    const detail = (event as CustomEvent<{ token?: string }>).detail;
    options.onTokenChange(detail?.token ?? null);
  };
  const handleClear = () => {
    options.onTokenChange(null);
  };

  widget.addEventListener("solve", handleSolve);
  widget.addEventListener("reset", handleClear);
  widget.addEventListener("error", handleClear);

  host.replaceChildren(widget);

  return {
    widget,
    cleanup: () => {
      widget.removeEventListener("solve", handleSolve);
      widget.removeEventListener("reset", handleClear);
      widget.removeEventListener("error", handleClear);
      host.replaceChildren();
    },
  };
}

/**
 * Web host for the self-hosted `<cap-widget>` custom element. Mounted imperatively inside a
 * container ref so React's custom-element attribute/event handling and SSR/Jest stay clean, and
 * `cap-widget` is loaded lazily on the client only.
 */
export default function BookingCaptcha({ onTokenChange, resetKey }: BookingCaptchaProps) {
  const { i18n } = useTranslation();
  const { isDark } = useAppTheme();
  const containerRef = useRef<ComponentRef<typeof View>>(null);
  const widgetRef = useRef<CapWidgetElement | null>(null);
  const onTokenChangeRef = useRef(onTokenChange);
  const lastResetKeyRef = useRef(resetKey);

  useEffect(() => {
    onTokenChangeRef.current = onTokenChange;
  }, [onTokenChange]);

  const apiEndpoint = `${buildUrl("/cap")}/`;
  const capTheme = isDark ? "dark" : "light";
  const capLang = i18n.language || "en";

  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;

    const host = containerRef.current as unknown as HTMLElement | null;
    if (!host || typeof host.replaceChildren !== "function") return;

    let cancelled = false;
    const { widget, cleanup } = mountCapWidget(host, {
      apiEndpoint,
      theme: capTheme,
      lang: capLang,
      onTokenChange: (token) => onTokenChangeRef.current(token),
    });
    widgetRef.current = widget;

    (window as Window & { CAP_CUSTOM_WASM_URL?: string }).CAP_CUSTOM_WASM_URL = CAP_WASM_URL;
    void import("cap-widget").catch(() => {
      if (!cancelled) {
        onTokenChangeRef.current(null);
      }
    });

    return () => {
      cancelled = true;
      widgetRef.current = null;
      cleanup();
    };
  }, [apiEndpoint, capTheme, capLang]);

  useEffect(() => {
    if (lastResetKeyRef.current === resetKey) return;
    lastResetKeyRef.current = resetKey;
    widgetRef.current?.reset?.();
    onTokenChangeRef.current(null);
  }, [resetKey]);

  return <View ref={containerRef} style={styles.wrapper} testID="booking-captcha" />;
}
