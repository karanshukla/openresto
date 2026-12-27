/**
 * @jest-environment ./jest-mocks/jsdomEnvironment.js
 */
import React from "react";

// Mock useWindowDimensions by targeting the internal module
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: jest.fn().mockReturnValue({ width: 1024, height: 768 }),
}));

import { render, screen, waitFor } from "@testing-library/react-native";
import { useWindowDimensions } from "react-native";
import AdminLayout from "@/app/admin/_layout";
import { checkSession } from "@/api/auth";
import { useRouter, usePathname } from "expo-router";

jest.mock("@/api/auth", () => ({
  checkSession: jest.fn(),
}));

jest.mock("expo-router", () => {
  const { View } = require("react-native");
  const React = require("react");
  const Slot = () => React.createElement(View, { testID: "slot" });
  const Stack = ({ children }: any) => React.createElement(View, { testID: "stack" }, children);
  Stack.Screen = () => null;
  return {
    Slot,
    Stack,
    Redirect: ({ href }: { href: string }) =>
      React.createElement(View, { testID: `redirect-${href}` }),
    useRouter: jest.fn(),
    usePathname: jest.fn().mockReturnValue("/admin/dashboard"),
    useSegments: jest.fn().mockReturnValue(["admin", "dashboard"]),
  };
});

jest.mock("@/components/layout/AdminSidebar", () => {
  const { View } = require("react-native");
  const React = require("react");
  return () => React.createElement(View, { testID: "sidebar" });
});

jest.mock("@/components/layout/AdminTabBar", () => {
  const { View } = require("react-native");
  const React = require("react");
  return () => React.createElement(View, { testID: "tab-bar" });
});

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));

jest.mock("@/context/BrandContext", () => ({
  useBrand: () => ({ appName: "Test App", primaryColor: "#000" }),
}));

describe("AdminLayout", () => {
  const mockRouter = {
    replace: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (useRouter as jest.Mock).mockReturnValue(mockRouter);
    (usePathname as jest.Mock).mockReturnValue("/dashboard");
    (useWindowDimensions as jest.Mock).mockReturnValue({ width: 1024, height: 768 });
    const { Platform } = require("react-native");
    Platform.OS = "web";
  });

  it("renders loading state initially", async () => {
    (checkSession as jest.Mock).mockReturnValue(new Promise(() => {}));
    render(<AdminLayout />);
    expect(screen.getByTestId("loading-screen")).toBeTruthy();
  });

  it("redirects to login if unauthenticated", async () => {
    (checkSession as jest.Mock).mockResolvedValue(null);
    render(<AdminLayout />);
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/admin/login"));
  });

  it("renders slot if authenticated and on web", async () => {
    (checkSession as jest.Mock).mockResolvedValue({ user: "admin" });
    render(<AdminLayout />);
    await waitFor(() => expect(screen.getByTestId("sidebar")).toBeTruthy());
    expect(screen.getByTestId("slot")).toBeTruthy();
  });

  it("sends a native visitor to the guest home rather than mounting the admin", async () => {
    const { Platform } = require("react-native");
    Platform.OS = "ios";
    (checkSession as jest.Mock).mockResolvedValue({ user: "admin" });
    render(<AdminLayout />);
    expect(screen.getByTestId("redirect-/")).toBeTruthy();
    expect(screen.queryByTestId("sidebar")).toBeNull();
    expect(screen.queryByTestId("slot")).toBeNull();
    // No session check either — the admin never mounts, so nothing asks who is signed in.
    expect(checkSession).not.toHaveBeenCalled();
  });

  it("renders login screen without gate", async () => {
    (usePathname as jest.Mock).mockReturnValue("/admin/login");
    (checkSession as jest.Mock).mockResolvedValue(null);
    render(<AdminLayout />);
    await waitFor(() => expect(screen.getByTestId("slot")).toBeTruthy());
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it.each(["/admin/dashboard", "/admin/locations", "/admin/settings/brand"])(
    "opens %s under a tab bar on a phone",
    async (path) => {
      (usePathname as jest.Mock).mockReturnValue(path);
      (checkSession as jest.Mock).mockResolvedValue({ user: "admin" });
      (useWindowDimensions as jest.Mock).mockReturnValue({ width: 599, height: 800 });
      render(<AdminLayout />);
      await waitFor(() => expect(screen.getByTestId("tab-bar")).toBeTruthy());
      expect(screen.getByTestId("slot")).toBeTruthy();
      expect(screen.queryByTestId("sidebar")).toBeNull();
    }
  );

  it("keeps the sidebar from 600 wide", async () => {
    (checkSession as jest.Mock).mockResolvedValue({ user: "admin" });
    (useWindowDimensions as jest.Mock).mockReturnValue({ width: 600, height: 1024 });
    render(<AdminLayout />);
    await waitFor(() => expect(screen.getByTestId("sidebar")).toBeTruthy());
    expect(screen.queryByTestId("tab-bar")).toBeNull();
  });
});
