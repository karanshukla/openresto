/**
 * @jest-environment ./jest-mocks/jsdomEnvironment.js
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { Platform } from "react-native";
import { render, waitFor } from "@testing-library/react-native";
import BookingCaptcha, { CAP_WASM_URL, mountCapWidget } from "@/components/booking/BookingCaptcha";

jest.mock("cap-widget", () => ({}));

jest.mock("@/hooks/use-app-theme", () => ({
  useAppTheme: () => ({
    isDark: false,
    colors: { card: "#fff", border: "#ddd", error: "#d00" },
    primaryColor: "#c2562b",
  }),
}));

describe("BookingCaptcha (web)", () => {
  const originalOS = Platform.OS;

  beforeEach(() => {
    Object.defineProperty(Platform, "OS", { value: "web", configurable: true });
  });

  afterEach(() => {
    Object.defineProperty(Platform, "OS", { value: originalOS, configurable: true });
    document.body.innerHTML = "";
  });

  it("mounts <cap-widget> with endpoint, theme, lang, and forwards solve/reset/error events", () => {
    const host = document.createElement("div");
    const onTokenChange = jest.fn();

    const { widget, cleanup } = mountCapWidget(host, {
      apiEndpoint: "/api/cap/",
      theme: "dark",
      lang: "fr",
      onTokenChange,
    });

    expect(host.firstElementChild).toBe(widget);
    expect(widget.tagName.toLowerCase()).toBe("cap-widget");
    expect(widget.getAttribute("data-cap-api-endpoint")).toBe("/api/cap/");
    expect(widget.getAttribute("data-cap-theme")).toBe("dark");
    expect(widget.getAttribute("data-cap-lang")).toBe("fr");

    widget.dispatchEvent(new CustomEvent("solve", { detail: { token: "cap-token-xyz" } }));
    expect(onTokenChange).toHaveBeenLastCalledWith("cap-token-xyz");

    widget.dispatchEvent(new CustomEvent("reset"));
    expect(onTokenChange).toHaveBeenLastCalledWith(null);

    widget.dispatchEvent(new CustomEvent("error", { detail: { code: "network_error" } }));
    expect(onTokenChange).toHaveBeenLastCalledWith(null);

    cleanup();
    expect(host.childElementCount).toBe(0);
  });

  it("ships the solver version the installed widget expects", () => {
    const root = join(__dirname, "../../..");
    const widget = readFileSync(join(root, "node_modules/cap-widget/src/cap.js"), "utf8");
    const version = /WASM_VERSION = "([^"]+)"/.exec(widget)?.[1];

    expect(CAP_WASM_URL).toBe(`/cap/cap_wasm-${version}.wasm`);
    expect(existsSync(join(root, "public", CAP_WASM_URL))).toBe(true);
  });

  it("clears the token when resetKey increments", async () => {
    const onTokenChange = jest.fn();
    const { rerender } = render(<BookingCaptcha onTokenChange={onTokenChange} resetKey={0} />);

    expect(onTokenChange).not.toHaveBeenCalled();

    rerender(<BookingCaptcha onTokenChange={onTokenChange} resetKey={1} />);
    await waitFor(() => {
      expect(onTokenChange).toHaveBeenCalledWith(null);
    });
  });
});
