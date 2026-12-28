/**
 * @jest-environment ./jest-mocks/jsdomEnvironment.js
 */
import React from "react";
import { act, render, fireEvent } from "@testing-library/react-native";
import { AppThemeProvider, useTheme } from "@/context/ThemeContext";
import { Platform, Text, TouchableOpacity } from "react-native";

const mockPrimary = { current: "#c2562b" };
jest.mock("@/context/BrandContext", () => ({
  useBrand: () => ({ appName: "Test", primaryColor: mockPrimary.current }),
}));

// Mock Platform.OS specifically
Object.defineProperty(Platform, "OS", {
  get: jest.fn(() => "web"),
  configurable: true,
});

const TestComponent = () => {
  const { colorScheme, preference, setPreference } = useTheme();
  return (
    <>
      <Text testID="scheme">{colorScheme}</Text>
      <Text testID="pref">{preference}</Text>
      <TouchableOpacity testID="btn-light" onPress={() => setPreference("light")} />
      <TouchableOpacity testID="btn-system" onPress={() => setPreference("system")} />
    </>
  );
};

let systemListeners: (() => void)[] = [];
let systemIsDark = true;

const mockSystem = (dark: boolean) => {
  systemIsDark = dark;
  systemListeners = [];
  window.matchMedia = jest.fn(() => ({
    get matches() {
      return systemIsDark;
    },
    addEventListener: (_type: string, listener: () => void) => systemListeners.push(listener),
    removeEventListener: (_type: string, listener: () => void) => {
      systemListeners = systemListeners.filter((l) => l !== listener);
    },
  })) as unknown as typeof window.matchMedia;
};

const switchSystem = (dark: boolean) =>
  act(() => {
    systemIsDark = dark;
    systemListeners.forEach((listener) => listener());
  });

describe("ThemeContext", () => {
  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
    mockPrimary.current = "#c2562b";
    document.documentElement.className = "";
    document.body.className = "";
    mockSystem(true);
    jest.spyOn(window, "requestAnimationFrame").mockImplementation((cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    });
  });

  it("provides default 'system' preference and matches system scheme", () => {
    const { getByTestId } = render(
      <AppThemeProvider>
        <TestComponent />
      </AppThemeProvider>
    );

    expect(getByTestId("pref").props.children).toBe("system");
    expect(getByTestId("scheme").props.children).toBe("dark"); // matchMedia: true
  });

  it("updates preference and persists to localStorage", () => {
    const { getByTestId } = render(
      <AppThemeProvider>
        <TestComponent />
      </AppThemeProvider>
    );

    fireEvent.press(getByTestId("btn-light"));

    expect(getByTestId("pref").props.children).toBe("light");
    expect(localStorage.getItem("openresto-theme")).toBe("light");
  });

  it("applies theme to document element on web", () => {
    render(
      <AppThemeProvider>
        <TestComponent />
      </AppThemeProvider>
    );

    expect(document.documentElement.className).toBe("dark");
  });

  it("setPreference('system') removes theme from localStorage", () => {
    localStorage.setItem("openresto-theme", "light");
    const { getByTestId } = render(
      <AppThemeProvider>
        <TestComponent />
      </AppThemeProvider>
    );
    fireEvent.press(getByTestId("btn-system"));
    expect(localStorage.getItem("openresto-theme")).toBeNull();
  });

  it("reads system scheme as light when prefers-dark media query is false", () => {
    mockSystem(false);
    const { getByTestId } = render(
      <AppThemeProvider>
        <TestComponent />
      </AppThemeProvider>
    );
    expect(getByTestId("scheme").props.children).toBe("light");
  });

  it("moves an open page with the system when it switches", () => {
    mockSystem(false);
    const { getByTestId } = render(
      <AppThemeProvider>
        <TestComponent />
      </AppThemeProvider>
    );

    switchSystem(true);

    expect(getByTestId("scheme").props.children).toBe("dark");
    expect(document.documentElement.className).toBe("dark");
  });

  it("ignores the system under an explicit pick, and catches up on 'system'", () => {
    mockSystem(false);
    const { getByTestId } = render(
      <AppThemeProvider>
        <TestComponent />
      </AppThemeProvider>
    );

    fireEvent.press(getByTestId("btn-light"));
    switchSystem(true);
    expect(getByTestId("scheme").props.children).toBe("light");

    fireEvent.press(getByTestId("btn-system"));
    expect(getByTestId("scheme").props.children).toBe("dark");
  });

  it("renders light, without failing, in a browser that has no matchMedia", () => {
    window.matchMedia = undefined as unknown as typeof window.matchMedia;
    const { getByTestId, unmount } = render(
      <AppThemeProvider>
        <TestComponent />
      </AppThemeProvider>
    );
    expect(getByTestId("scheme").props.children).toBe("light");
    unmount();
  });

  it("the default context setter is a no-op when used outside provider", () => {
    function Outside() {
      const { setPreference } = useTheme();
      setPreference("light");
      return null;
    }
    render(<Outside />);
    // Verifies default context setter doesn't throw
  });

  it("early-returns for non-web platform (covers Platform.OS guards)", () => {
    Object.defineProperty(Platform, "OS", {
      get: jest.fn(() => "ios"),
      configurable: true,
    });
    const { getByTestId } = render(
      <AppThemeProvider>
        <TestComponent />
      </AppThemeProvider>
    );
    expect(getByTestId("pref").props.children).toBe("system");
    fireEvent.press(getByTestId("btn-light"));
    expect(localStorage.getItem("openresto-theme")).toBeNull();
    // Nothing reaches the DOM either: `document.body` does not exist on a device, so the
    // theme-ready class the web build waits on is never asked for.
    expect(document.body.classList.contains("theme-ready")).toBe(false);
    expect(window.requestAnimationFrame).not.toHaveBeenCalled();
    Object.defineProperty(Platform, "OS", {
      get: jest.fn(() => "web"),
      configurable: true,
    });
  });

  // The page behind everything follows the brand: warm neutrals under the default terracotta,
  // cool greys under a brand's own colour. The tone is stored for the next visit's pre-paint.
  it.each([
    ["the default primary", "#c2562b", "dark", "#16130f", "warm"],
    ["a custom primary", "#059669", "dark neutral-cool", "#111214", "cool"],
  ])("paints the document for %s", (_label, primary, className, background, tone) => {
    mockPrimary.current = primary;
    render(
      <AppThemeProvider>
        <TestComponent />
      </AppThemeProvider>
    );
    const html = document.documentElement;
    expect(html.className).toBe(className);
    expect(html.style.backgroundColor).toBe(hexToRgb(background));
    expect(html.style.getPropertyValue("--or-focus")).toBe(primary);
    expect(localStorage.getItem("openresto-neutral-tone")).toBe(tone);
  });
});

function hexToRgb(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}
