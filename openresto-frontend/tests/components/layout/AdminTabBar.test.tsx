import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { usePathname } from "expo-router";
import AdminTabBar from "@/components/layout/AdminTabBar";
import { getUnreadCount } from "@/api/notifications";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  usePathname: jest.fn(),
  useRouter: () => ({ push: mockPush }),
}));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("@/context/BrandContext", () => ({ useBrand: () => ({ primaryColor: "#0a7ea4" }) }));
jest.mock("@/hooks/use-color-scheme", () => ({ useColorScheme: () => "light" }));
jest.mock("@/api/notifications", () => ({ getUnreadCount: jest.fn() }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

async function renderAt(path: string, unread = 0) {
  (usePathname as jest.Mock).mockReturnValue(path);
  (getUnreadCount as jest.Mock).mockResolvedValue(unread);
  render(<AdminTabBar />);
  await act(async () => {});
}

const currentTabs = () =>
  screen
    .getAllByTestId(/^admin-tab-(?!bar)/)
    .filter((tab) => tab.props["aria-current"] === "page")
    .map((tab) => tab.props.testID);

describe("AdminTabBar", () => {
  it("offers the four working screens and More", async () => {
    await renderAt("/admin/dashboard");
    expect(screen.getAllByTestId(/^admin-tab-(?!bar)/).map((tab) => tab.props.testID)).toEqual([
      "admin-tab-overview",
      "admin-tab-bookings",
      "admin-tab-tonight",
      "admin-tab-waitlist",
      "admin-tab-more",
    ]);
    fireEvent.press(screen.getByTestId("admin-tab-tonight"));
    expect(mockPush).toHaveBeenCalledWith("/admin/tonight");
  });

  it.each([
    ["/admin/bookings", ["admin-tab-bookings"]],
    ["/admin/more", ["admin-tab-more"]],
    ["/admin/notifications", ["admin-tab-more"]],
    ["/admin/settings/brand", []],
  ])("at %s marks %j current", async (path, expected) => {
    await renderAt(path);
    expect(currentTabs()).toEqual(expected);
  });

  it("announces unread notifications on More", async () => {
    await renderAt("/admin/dashboard", 3);
    expect(screen.getByLabelText("More, 3 unread")).toBeTruthy();
  });
});
