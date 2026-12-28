import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import AdminMoreScreen from "@/app/admin/more";
import { useAdminPhone } from "@/hooks/use-admin-phone";
import { useAuth } from "@/context/AuthContext";

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockSignOut = jest.fn().mockResolvedValue(undefined);

jest.mock("expo-router", () => {
  const { Text } = require("react-native");
  return {
    usePathname: () => "/admin/more",
    useRouter: () => ({ push: mockPush, replace: mockReplace }),
    Redirect: ({ href }: { href: string }) => <Text>{`redirect ${href}`}</Text>,
  };
});
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("@/hooks/use-admin-phone", () => ({ useAdminPhone: jest.fn() }));
jest.mock("@/hooks/use-color-scheme", () => ({ useColorScheme: () => "light" }));
jest.mock("@/context/BrandContext", () => ({ useBrand: () => ({ primaryColor: "#0a7ea4" }) }));
jest.mock("@/context/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("@/components/common/LanguageSwitcher", () => () => null);
jest.mock("@/components/common/ThemeSwitcher", () => {
  const { Text } = require("react-native");
  return () => <Text>theme switcher</Text>;
});
jest.mock("@/api/notifications", () => ({ getUnreadCount: jest.fn().mockResolvedValue(2) }));

const signedInAs = (displayName: string | null) =>
  (useAuth as jest.Mock).mockReturnValue({
    user: { id: 1, email: "dee@test.com", displayName, role: "Manager" },
    signOut: mockSignOut,
  });

async function renderScreen() {
  render(<AdminMoreScreen />);
  await act(async () => {});
}

describe("AdminMoreScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useAdminPhone as jest.Mock).mockReturnValue(true);
    signedInAs("Dee");
  });

  it("opens notifications, naming how many are unread", async () => {
    await renderScreen();
    expect(screen.getByText("Dee")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Notifications, 2 unread"));
    expect(mockPush).toHaveBeenCalledWith("/admin/notifications");
  });

  it("offers the theme, goes back to the site and logs out", async () => {
    await renderScreen();
    expect(screen.getByText("theme switcher")).toBeTruthy();
    fireEvent.press(screen.getByText("Back to site"));
    expect(mockPush).toHaveBeenCalledWith("/");
    fireEvent.press(screen.getByText("Log out"));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/admin/login"));
    expect(mockSignOut).toHaveBeenCalled();
  });

  it("shows the email of an account with no name", async () => {
    signedInAs(null);
    await renderScreen();
    expect(screen.getByText("dee@test.com")).toBeTruthy();
  });

  it("renders without an account while a session check is throttled", async () => {
    (useAuth as jest.Mock).mockReturnValue({ user: null, signOut: mockSignOut });
    await renderScreen();
    expect(screen.getByText("Log out")).toBeTruthy();
  });

  it("hands a wider window back to the sidebar", async () => {
    (useAdminPhone as jest.Mock).mockReturnValue(false);
    await renderScreen();
    expect(screen.getByText("redirect /admin/dashboard")).toBeTruthy();
  });
});
