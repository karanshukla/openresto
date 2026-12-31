import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { BookingProtectionCard } from "@/components/admin/settings/BookingProtectionCard";
import { saveBrandSettings } from "@/api/admin";

const mockBrand = {
  appName: "Test Bistro",
  primaryColor: "#c2562b",
  bookingCaptchaEnabled: false,
};

jest.mock("@/context/BrandContext", () => ({
  useBrand: () => mockBrand,
}));

jest.mock("@/hooks/use-app-theme", () => ({
  useAppTheme: () => ({
    isDark: false,
    colors: { card: "#fff", border: "#ddd", muted: "#666", error: "#d00" },
    primaryColor: "#c2562b",
  }),
}));

jest.mock("@/api/admin", () => ({
  saveBrandSettings: jest.fn(),
}));

const baseProps = {
  borderColor: "#ddd",
  mutedColor: "#666",
  cardBg: "#fff",
};

describe("BookingProtectionCard", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockBrand.bookingCaptchaEnabled = false;
    (saveBrandSettings as jest.Mock).mockResolvedValue({ ok: true, message: "Saved" });
  });

  it("renders off by default and autosaves when toggled on", async () => {
    render(<BookingProtectionCard {...baseProps} />);

    expect(screen.getByText("Booking protection")).toBeTruthy();
    expect(screen.getByText("Off")).toBeTruthy();

    const toggle = screen.getByTestId("booking-captcha-toggle");
    expect(toggle.props.accessibilityState).toEqual({ checked: false });

    fireEvent.press(toggle);

    expect(screen.getByText("Human verification on")).toBeTruthy();
    await waitFor(
      () => {
        expect(saveBrandSettings).toHaveBeenCalledWith({ bookingCaptchaEnabled: true });
      },
      { timeout: 3000 }
    );
  });

  it("reflects an enabled brand setting and autosaves when toggled off", async () => {
    mockBrand.bookingCaptchaEnabled = true;
    render(<BookingProtectionCard {...baseProps} />);

    expect(screen.getByText("Human verification on")).toBeTruthy();

    fireEvent.press(screen.getByTestId("booking-captcha-toggle"));

    expect(screen.getByText("Off")).toBeTruthy();
    await waitFor(
      () => {
        expect(saveBrandSettings).toHaveBeenCalledWith({ bookingCaptchaEnabled: false });
      },
      { timeout: 3000 }
    );
  });
});
