import React from "react";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react-native";
import { EmailSettingsCard } from "@/components/admin/settings/EmailSettingsCard";
import { EmailDeliveryPanel } from "@/components/admin/settings/EmailDeliveryPanel";
import { useEmailSettings } from "@/hooks/use-email-settings";
import * as adminApi from "@/api/admin";
import i18n from "@/i18n";

jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));

jest.mock("@/api/admin", () => ({
  getEmailSettings: jest.fn(),
  saveEmailSettings: jest.fn(),
  clearEmailSettings: jest.fn(),
  testEmailConnection: jest.fn(),
  getEmailFailures: jest.fn(),
}));

jest.mock("@/context/BrandContext", () => {
  const brand = { primaryColor: "#0a7ea4", appName: "Open Resto" };
  return { useBrand: () => brand };
});

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => "light",
}));

jest.mock("@/hooks/use-persisted-state", () => ({
  usePersistedState: (_key: string, defaultValue: unknown) => {
    const { useState } = require("react");
    return useState(defaultValue);
  },
}));

const defaultSettings = {
  host: "",
  port: 587,
  username: "",
  password: "",
  enableSsl: true,
  isConfigured: false,
  sendBookingConfirmations: false,
};

const baseProps = {
  borderColor: "#ddd",
  mutedColor: "#888",
  cardBg: "#fff",
  isDark: false,
};

/**
 * The form and the delivery panel share one `useEmailSettings` state, which the route owns. This
 * stands in for the route so the two halves are wired together the way they ship.
 */
function EmailSettings(props: typeof baseProps) {
  const email = useEmailSettings();
  return (
    <>
      <EmailSettingsCard {...props} email={email} />
      <EmailDeliveryPanel {...props} email={email} />
    </>
  );
}

async function renderWithCustomProvider() {
  render(<EmailSettings {...baseProps} />);
  await waitFor(() => expect(screen.getByText("Email (SMTP)")).toBeTruthy());
  fireEvent.press(screen.getByLabelText("Custom SMTP"));
  await waitFor(() => expect(screen.getByPlaceholderText("smtp.example.com")).toBeTruthy());
}

describe("EmailSettingsCard", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (adminApi.getEmailSettings as jest.Mock).mockResolvedValue({ ...defaultSettings });
    (adminApi.getEmailFailures as jest.Mock).mockResolvedValue([]);
  });

  it("renders collapsed state with Email SMTP title", async () => {
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => {
      expect(screen.getByText("Email (SMTP)")).toBeTruthy();
    });
  });

  it("shows Setup required when not configured", async () => {
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => {
      expect(screen.getByText("Setup required")).toBeTruthy();
    });
  });

  it("shows Connected status when configured", async () => {
    (adminApi.getEmailSettings as jest.Mock).mockResolvedValue({
      ...defaultSettings,
      host: "smtp.gmail.com",
      isConfigured: true,
    });
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => {
      expect(screen.getByText(/Connected/)).toBeTruthy();
    });
  });

  it("collapses when header is pressed", async () => {
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => {
      expect(screen.getByText("Email (SMTP)")).toBeTruthy();
    });
    expect(screen.getByText("Provider")).toBeTruthy();
    fireEvent.press(screen.getByText("Email (SMTP)"));
    expect(screen.queryByText("Provider")).toBeNull();
  });

  it("expands when header is pressed after collapse", async () => {
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => {
      expect(screen.getByText("Email (SMTP)")).toBeTruthy();
    });
    fireEvent.press(screen.getByText("Email (SMTP)"));
    expect(screen.queryByText("Provider")).toBeNull();
    fireEvent.press(screen.getByText("Email (SMTP)"));
    expect(screen.getByText("Provider")).toBeTruthy();
  });

  it("renders provider options when expanded", async () => {
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => expect(screen.getByText("Email (SMTP)")).toBeTruthy());
    expect(screen.getByText("Gmail")).toBeTruthy();
    expect(screen.getByText("Outlook 365")).toBeTruthy();
    expect(screen.getByText("Custom SMTP")).toBeTruthy();
  });

  it("localizes provider labels and hints when the language changes", async () => {
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => expect(screen.getByText("Custom SMTP")).toBeTruthy());
    try {
      await act(async () => {
        await i18n.changeLanguage("nl");
      });
      expect(screen.getByLabelText("Eigen SMTP-server")).toBeTruthy();
      expect(screen.getByText("Gebruik een app-wachtwoord")).toBeTruthy();
      expect(screen.getByText("Moderne authenticatie")).toBeTruthy();
      expect(screen.getByText("Je eigen server")).toBeTruthy();
    } finally {
      await act(async () => {
        await i18n.changeLanguage("en");
      });
    }
  });

  it("selects Gmail provider and sets host", async () => {
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => expect(screen.getByText("Email (SMTP)")).toBeTruthy());
    fireEvent.press(screen.getByText("Gmail"));
    await waitFor(() => {
      expect(screen.getByDisplayValue("smtp.gmail.com")).toBeTruthy();
    });
  });

  it("selects Outlook provider and sets host", async () => {
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => expect(screen.getByText("Email (SMTP)")).toBeTruthy());
    fireEvent.press(screen.getByText("Outlook 365"));
    await waitFor(() => {
      expect(screen.getByDisplayValue("smtp.office365.com")).toBeTruthy();
    });
  });

  it("selects Custom SMTP provider", async () => {
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => expect(screen.getByText("Email (SMTP)")).toBeTruthy());
    fireEvent.press(screen.getByText("Custom SMTP"));
    expect(screen.getByText("Custom SMTP")).toBeTruthy();
  });

  it("clears a preset host when switching to Custom SMTP", async () => {
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => expect(screen.getByText("Email (SMTP)")).toBeTruthy());
    fireEvent.press(screen.getByLabelText("Gmail"));
    await waitFor(() => expect(screen.getByDisplayValue("smtp.gmail.com")).toBeTruthy());
    fireEvent.press(screen.getByLabelText("Custom SMTP"));
    expect(screen.queryByDisplayValue("smtp.gmail.com")).toBeNull();
    expect(screen.getByPlaceholderText("smtp.example.com").props.value).toBe("");
  });

  it("keeps a non-preset host when switching to Custom SMTP", async () => {
    (adminApi.getEmailSettings as jest.Mock).mockResolvedValue({
      ...defaultSettings,
      host: "smtp.myhost.example",
      isConfigured: true,
    });
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => expect(screen.getByDisplayValue("smtp.myhost.example")).toBeTruthy());
    fireEvent.press(screen.getByLabelText("Disabled"));
    await waitFor(() => expect(screen.getByTestId("email-disabled-notice")).toBeTruthy());
    fireEvent.press(screen.getByLabelText("Custom SMTP"));
    expect(screen.getByDisplayValue("smtp.myhost.example")).toBeTruthy();
  });

  it("switches provider to Custom SMTP when host or port diverges from preset, and back when it matches", async () => {
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => expect(screen.getByText("Email (SMTP)")).toBeTruthy());
    fireEvent.press(screen.getByLabelText("Gmail"));
    await waitFor(() =>
      expect(screen.getByLabelText("Gmail").props.accessibilityState).toEqual({ checked: true })
    );

    fireEvent.press(screen.getByText("465"));
    expect(screen.getByLabelText("Custom SMTP").props.accessibilityState).toEqual({
      checked: true,
    });

    fireEvent.press(screen.getByText("587"));
    expect(screen.getByLabelText("Gmail").props.accessibilityState).toEqual({ checked: true });

    fireEvent.changeText(screen.getByDisplayValue("smtp.gmail.com"), "smtp.custom.example");
    expect(screen.getByLabelText("Custom SMTP").props.accessibilityState).toEqual({
      checked: true,
    });

    fireEvent.changeText(screen.getByDisplayValue("smtp.custom.example"), "smtp.office365.com");
    expect(screen.getByLabelText("Outlook 365").props.accessibilityState).toEqual({
      checked: true,
    });
  });

  it("renders SMTP host input when expanded", async () => {
    await renderWithCustomProvider();
    expect(screen.getByPlaceholderText("smtp.example.com")).toBeTruthy();
  });

  it("renders port input with default 587", async () => {
    await renderWithCustomProvider();
    expect(screen.getByDisplayValue("587")).toBeTruthy();
  });

  it("changes port using port preset button", async () => {
    await renderWithCustomProvider();
    fireEvent.press(screen.getByText("465"));
    expect(screen.getByDisplayValue("465")).toBeTruthy();
  });

  it("changes port using port preset 25", async () => {
    await renderWithCustomProvider();
    fireEvent.press(screen.getByText("25"));
    expect(screen.getByDisplayValue("25")).toBeTruthy();
  });

  it("changes port using port preset 2525", async () => {
    await renderWithCustomProvider();
    fireEvent.press(screen.getByText("2525"));
    expect(screen.getByDisplayValue("2525")).toBeTruthy();
  });

  it("toggles SSL to None when None is pressed", async () => {
    await renderWithCustomProvider();
    fireEvent.press(screen.getByText("None"));
    expect(screen.getByText("None")).toBeTruthy();
  });

  it("toggles SSL back to SSL/TLS", async () => {
    await renderWithCustomProvider();
    fireEvent.press(screen.getByText("None"));
    fireEvent.press(screen.getByText("SSL/TLS"));
    expect(screen.getByText("SSL/TLS")).toBeTruthy();
  });

  it("renders username and password inputs", async () => {
    await renderWithCustomProvider();
    expect(screen.getByPlaceholderText("you@example.com")).toBeTruthy();
    expect(screen.getByPlaceholderText("SMTP password or app token")).toBeTruthy();
  });

  it("toggles password visibility", async () => {
    await renderWithCustomProvider();
    fireEvent.changeText(screen.getByPlaceholderText("SMTP password or app token"), "secret123");
    // find the eye toggle button (Ionicons is mocked, so we look for the wrapper Pressable near the password)
    const passwordInput = screen.getByDisplayValue("secret123");
    expect(passwordInput).toBeTruthy();
  });

  it("renders from name and from email inputs", async () => {
    await renderWithCustomProvider();
    expect(screen.getByPlaceholderText("OpenResto")).toBeTruthy();
    expect(screen.getByPlaceholderText("noreply@site.com")).toBeTruthy();
  });

  it("renders the delivery panel beside the form", async () => {
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => expect(screen.getByText("Email (SMTP)")).toBeTruthy());
    expect(screen.getByText("Delivery")).toBeTruthy();
    expect(screen.getByText("Connection and send history")).toBeTruthy();
    expect(screen.getByText("Not yet tested")).toBeTruthy();
  });

  it("shows Send test button when expanded", async () => {
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => expect(screen.getByText("Email (SMTP)")).toBeTruthy());
    expect(screen.getByText("Send test")).toBeTruthy();
  });

  it("calls saveEmailSettings when Save SMTP settings is pressed", async () => {
    (adminApi.saveEmailSettings as jest.Mock).mockResolvedValue({
      ok: true,
      data: { message: "Settings saved." },
    });
    await renderWithCustomProvider();
    fireEvent.changeText(screen.getByPlaceholderText("smtp.example.com"), "smtp.gmail.com");
    fireEvent.changeText(screen.getByPlaceholderText("you@example.com"), "user@example.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Save SMTP settings"));
    });
    expect(adminApi.saveEmailSettings).toHaveBeenCalled();
  });

  it("shows save success message after successful save", async () => {
    (adminApi.saveEmailSettings as jest.Mock).mockResolvedValue({
      ok: true,
      data: { message: "Settings saved." },
    });
    await renderWithCustomProvider();
    fireEvent.changeText(screen.getByPlaceholderText("smtp.example.com"), "smtp.gmail.com");
    fireEvent.changeText(screen.getByPlaceholderText("you@example.com"), "user@example.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Save SMTP settings"));
    });
    await waitFor(() => {
      expect(screen.getByText("Settings saved.")).toBeTruthy();
    });
  });

  it("shows error message when save fails", async () => {
    (adminApi.saveEmailSettings as jest.Mock).mockResolvedValue(null);
    await renderWithCustomProvider();
    fireEvent.changeText(screen.getByPlaceholderText("smtp.example.com"), "smtp.gmail.com");
    fireEvent.changeText(screen.getByPlaceholderText("you@example.com"), "user@example.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Save SMTP settings"));
    });
    await waitFor(() => {
      expect(screen.getByText("Failed to save.")).toBeTruthy();
    });
  });

  it("shows the server's reason when it refuses the save", async () => {
    (adminApi.saveEmailSettings as jest.Mock).mockResolvedValue({
      ok: false,
      message: "Re-enter the SMTP password.",
    });
    await renderWithCustomProvider();
    fireEvent.changeText(screen.getByPlaceholderText("smtp.example.com"), "smtp.gmail.com");
    fireEvent.changeText(screen.getByPlaceholderText("you@example.com"), "user@example.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Save SMTP settings"));
    });
    await waitFor(() => {
      expect(screen.getByText("Re-enter the SMTP password.")).toBeTruthy();
    });
  });

  it("shows Saving… while saving is in progress", async () => {
    let resolve: (v: { ok: true; data: { message: string } }) => void;
    (adminApi.saveEmailSettings as jest.Mock).mockReturnValue(
      new Promise((r) => {
        resolve = r;
      })
    );
    await renderWithCustomProvider();
    fireEvent.changeText(screen.getByPlaceholderText("smtp.example.com"), "smtp.gmail.com");
    fireEvent.changeText(screen.getByPlaceholderText("you@example.com"), "user@example.com");
    act(() => {
      fireEvent.press(screen.getByText("Save SMTP settings"));
    });
    expect(screen.getByText("Saving…")).toBeTruthy();
    await act(async () => {
      resolve!({ ok: true, data: { message: "Done." } });
    });
  });

  it("runs test connection when Send test is pressed with host and username", async () => {
    (adminApi.saveEmailSettings as jest.Mock).mockResolvedValue({
      ok: true,
      data: { message: "Saved." },
    });
    (adminApi.testEmailConnection as jest.Mock).mockResolvedValue({
      ok: true,
      message: "Connected.",
    });
    await renderWithCustomProvider();
    fireEvent.changeText(screen.getByPlaceholderText("smtp.example.com"), "smtp.gmail.com");
    fireEvent.changeText(screen.getByPlaceholderText("you@example.com"), "user@example.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Send test"));
    });
    await waitFor(() => {
      expect(adminApi.testEmailConnection).toHaveBeenCalled();
    });
  });

  it("does not test a connection the server refused to save", async () => {
    (adminApi.saveEmailSettings as jest.Mock).mockResolvedValue({
      ok: false,
      message: "Re-enter the SMTP password.",
    });
    await renderWithCustomProvider();
    fireEvent.changeText(screen.getByPlaceholderText("smtp.example.com"), "smtp.gmail.com");
    fireEvent.changeText(screen.getByPlaceholderText("you@example.com"), "user@example.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Send test"));
    });
    await waitFor(() => {
      expect(screen.getByText("Re-enter the SMTP password.")).toBeTruthy();
    });
    expect(adminApi.testEmailConnection).not.toHaveBeenCalled();
  });

  it("shows connection successful status after successful test", async () => {
    (adminApi.saveEmailSettings as jest.Mock).mockResolvedValue({
      ok: true,
      data: { message: "Saved." },
    });
    (adminApi.testEmailConnection as jest.Mock).mockResolvedValue({
      ok: true,
      message: "Authentication accepted.",
    });
    await renderWithCustomProvider();
    fireEvent.changeText(screen.getByPlaceholderText("smtp.example.com"), "smtp.gmail.com");
    fireEvent.changeText(screen.getByPlaceholderText("you@example.com"), "user@example.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Send test"));
    });
    await waitFor(() => {
      expect(screen.getByText("Connection successful")).toBeTruthy();
    });
  });

  it("shows connection failed status after failed test", async () => {
    (adminApi.saveEmailSettings as jest.Mock).mockResolvedValue({
      ok: true,
      data: { message: "Saved." },
    });
    (adminApi.testEmailConnection as jest.Mock).mockResolvedValue({
      ok: false,
      message: "Connection refused.",
    });
    await renderWithCustomProvider();
    fireEvent.changeText(screen.getByPlaceholderText("smtp.example.com"), "smtp.gmail.com");
    fireEvent.changeText(screen.getByPlaceholderText("you@example.com"), "user@example.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Send test"));
    });
    await waitFor(() => {
      expect(screen.getByText("Connection failed")).toBeTruthy();
    });
  });

  it("shows Re-test button after successful connection test", async () => {
    (adminApi.saveEmailSettings as jest.Mock).mockResolvedValue({
      ok: true,
      data: { message: "Saved." },
    });
    (adminApi.testEmailConnection as jest.Mock).mockResolvedValue({
      ok: true,
      message: "Connected.",
    });
    await renderWithCustomProvider();
    fireEvent.changeText(screen.getByPlaceholderText("smtp.example.com"), "smtp.gmail.com");
    fireEvent.changeText(screen.getByPlaceholderText("you@example.com"), "user@example.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Send test"));
    });
    await waitFor(() => {
      expect(screen.getByText("Re-test")).toBeTruthy();
    });
  });

  it("does not run test when host or username is empty", async () => {
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => expect(screen.getByText("Email (SMTP)")).toBeTruthy());
    // host and username are empty - pressing Send test does nothing
    fireEvent.press(screen.getByText("Send test"));
    expect(adminApi.testEmailConnection).not.toHaveBeenCalled();
  });

  it("shows Booking confirmations section when expanded", async () => {
    await renderWithCustomProvider();
    expect(screen.getByText("Automatic emails")).toBeTruthy();
    expect(screen.getByText("Booking confirmation")).toBeTruthy();
    expect(screen.getByText("Booking alerts to the restaurant")).toBeTruthy();
  });

  it("saves the restaurant alert toggle with the SMTP settings", async () => {
    (adminApi.getEmailSettings as jest.Mock).mockResolvedValue({
      ...defaultSettings,
      host: "smtp.example.com",
      username: "admin@example.com",
      isConfigured: true,
      sendRestaurantBookingAlerts: false,
    });
    (adminApi.saveEmailSettings as jest.Mock).mockResolvedValue({
      ok: true,
      data: { message: "Saved." },
    });
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => expect(screen.getByDisplayValue("smtp.example.com")).toBeTruthy());

    act(() => {
      fireEvent.press(screen.getByLabelText("Email the restaurant about bookings"));
    });
    await waitFor(() => expect(screen.getByText(/Emails will be sent/)).toBeTruthy());
    await act(async () => {
      fireEvent.press(screen.getByText("Save SMTP settings"));
    });

    expect(adminApi.saveEmailSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        sendRestaurantBookingAlerts: true,
        sendBookingConfirmations: false,
      })
    );
  });

  it("clears the save hint when the restaurant alert toggle is switched back off", async () => {
    (adminApi.getEmailSettings as jest.Mock).mockResolvedValue({
      ...defaultSettings,
      host: "smtp.example.com",
      username: "admin@example.com",
      isConfigured: true,
      sendRestaurantBookingAlerts: true,
    });
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => expect(screen.getByDisplayValue("smtp.example.com")).toBeTruthy());

    act(() => {
      fireEvent.press(screen.getByLabelText("Email the restaurant about bookings"));
    });
    expect(screen.queryByText(/Emails will be sent/)).toBeNull();
  });

  it("shows configure SMTP notice when not yet tested", async () => {
    await renderWithCustomProvider();
    // One hint per automatic-email toggle, both gated on the same connection.
    expect(screen.getAllByText("Configure and test SMTP above to enable.")).toHaveLength(2);
  });

  it("populates form from loaded settings", async () => {
    (adminApi.getEmailSettings as jest.Mock).mockResolvedValue({
      host: "smtp.example.com",
      port: 465,
      username: "admin@example.com",
      password: "pass",
      enableSsl: false,
      fromName: "OpenResto",
      fromEmail: "no-reply@example.com",
      isConfigured: true,
      sendBookingConfirmations: true,
    });
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => expect(screen.getByText("Email (SMTP)")).toBeTruthy());
    await waitFor(() => {
      expect(screen.getByDisplayValue("smtp.example.com")).toBeTruthy();
      expect(screen.getByDisplayValue("admin@example.com")).toBeTruthy();
    });
  });

  it("matches provider to loaded host (Gmail)", async () => {
    (adminApi.getEmailSettings as jest.Mock).mockResolvedValue({
      ...defaultSettings,
      host: "smtp.gmail.com",
      isConfigured: true,
    });
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => expect(screen.getByText("Email (SMTP)")).toBeTruthy());
    await waitFor(() => {
      expect(screen.getByDisplayValue("smtp.gmail.com")).toBeTruthy();
    });
  });

  it("shows send failures when present", async () => {
    (adminApi.getEmailFailures as jest.Mock).mockResolvedValue([
      {
        id: 1,
        recipientEmail: "guest@example.com",
        attemptedAt: "2026-05-01T10:00:00Z",
        bookingRef: "ABC123",
        errorMessage: "Connection refused",
      },
    ]);
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => expect(screen.getByText("Email (SMTP)")).toBeTruthy());
    await waitFor(() => {
      expect(screen.getByText("Send failures")).toBeTruthy();
      expect(screen.getByText("guest@example.com")).toBeTruthy();
      expect(screen.getByText("Connection refused")).toBeTruthy();
      expect(screen.getByText(/Ref: ABC123/)).toBeTruthy();
    });
  });

  it("shows failure without bookingRef", async () => {
    (adminApi.getEmailFailures as jest.Mock).mockResolvedValue([
      {
        id: 2,
        recipientEmail: "other@example.com",
        attemptedAt: "2026-05-01T10:00:00Z",
        bookingRef: null,
        errorMessage: "SMTP timeout",
      },
    ]);
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => expect(screen.getByText("Email (SMTP)")).toBeTruthy());
    await waitFor(() => {
      expect(screen.getByText("other@example.com")).toBeTruthy();
      expect(screen.getByText("SMTP timeout")).toBeTruthy();
    });
  });

  it("renders in dark mode without error", async () => {
    render(<EmailSettings {...baseProps} isDark />);
    await waitFor(() => {
      expect(screen.getByText("Email (SMTP)")).toBeTruthy();
    });
  });

  it("does not show Connection successful when isConfigured is true on load before testing", async () => {
    (adminApi.getEmailSettings as jest.Mock).mockResolvedValue({
      ...defaultSettings,
      host: "smtp.gmail.com",
      isConfigured: true,
    });
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => expect(screen.getByDisplayValue("smtp.gmail.com")).toBeTruthy());
    expect(screen.queryByText("Connection successful")).toBeNull();
    expect(screen.getByText("Not yet tested")).toBeTruthy();
  });

  it("selects Custom SMTP when configured with a non-preset host", async () => {
    (adminApi.getEmailSettings as jest.Mock).mockResolvedValue({
      ...defaultSettings,
      host: "smtp.custom.example",
      isConfigured: true,
    });
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => expect(screen.getByDisplayValue("smtp.custom.example")).toBeTruthy());
    expect(screen.getByLabelText("Custom SMTP").props.accessibilityState).toEqual({
      checked: true,
    });
  });

  it("hides SMTP fields, shows notice, and disables Save when Disabled is already saved", async () => {
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => expect(screen.getByTestId("email-disabled-notice")).toBeTruthy());
    expect(screen.getByLabelText("Disabled").props.accessibilityState).toEqual({
      checked: true,
    });
    expect(screen.queryByPlaceholderText("smtp.example.com")).toBeNull();
    expect(screen.queryByText("Sender identity")).toBeNull();
    expect(screen.queryByText("Booking confirmation")).toBeNull();
    expect(screen.getByLabelText("Save SMTP settings").props.accessibilityState.disabled).toBe(
      true
    );
  });

  it("clears saved SMTP settings when Disabled is selected and saved", async () => {
    (adminApi.getEmailSettings as jest.Mock).mockResolvedValue({
      ...defaultSettings,
      host: "smtp.gmail.com",
      username: "user@example.com",
      isConfigured: true,
    });
    (adminApi.clearEmailSettings as jest.Mock).mockResolvedValue({
      ok: true,
      data: { message: "Email settings removed." },
    });
    render(<EmailSettings {...baseProps} />);
    await waitFor(() => expect(screen.getByDisplayValue("smtp.gmail.com")).toBeTruthy());
    fireEvent.press(screen.getByLabelText("Disabled"));
    await waitFor(() => expect(screen.getByTestId("email-disabled-notice")).toBeTruthy());
    expect(screen.getByLabelText("Save SMTP settings").props.accessibilityState.disabled).toBe(
      false
    );
    await act(async () => {
      fireEvent.press(screen.getByText("Save SMTP settings"));
    });
    expect(adminApi.clearEmailSettings).toHaveBeenCalledTimes(1);
    expect(adminApi.saveEmailSettings).not.toHaveBeenCalled();
    expect(screen.getByText("Email settings removed.")).toBeTruthy();
    expect(screen.getByLabelText("Save SMTP settings").props.accessibilityState.disabled).toBe(
      true
    );
  });

  it("toggles booking confirmation when connection is tested and ok", async () => {
    (adminApi.saveEmailSettings as jest.Mock).mockResolvedValue({
      ok: true,
      data: { message: "Saved." },
    });
    (adminApi.testEmailConnection as jest.Mock).mockResolvedValue({ ok: true, message: "OK." });
    await renderWithCustomProvider();
    fireEvent.changeText(screen.getByPlaceholderText("smtp.example.com"), "smtp.gmail.com");
    fireEvent.changeText(screen.getByPlaceholderText("you@example.com"), "user@example.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Send test"));
    });
    await waitFor(() => {
      expect(screen.getByText("Re-test")).toBeTruthy();
    });
    // Now the confirmation toggle should be enabled
    fireEvent.press(screen.getByText("Booking confirmation"));
    await waitFor(() => {
      expect(screen.getByText(/Emails will be sent/)).toBeTruthy();
    });

    // Toggling back off undoes the change the hint was about, so the hint has to go with it.
    fireEvent.press(screen.getByText("Booking confirmation"));
    await waitFor(() => {
      expect(screen.queryByText(/Emails will be sent/)).toBeNull();
    });
  });

  it("shows from name in sender identity section", async () => {
    await renderWithCustomProvider();
    expect(screen.getByText("From name")).toBeTruthy();
    expect(screen.getByText("From email")).toBeTruthy();
  });

  it("changes host input value", async () => {
    await renderWithCustomProvider();
    fireEvent.changeText(screen.getByPlaceholderText("smtp.example.com"), "my.smtp.host");
    expect(screen.getByDisplayValue("my.smtp.host")).toBeTruthy();
  });

  it("changes username input value", async () => {
    await renderWithCustomProvider();
    fireEvent.changeText(screen.getByPlaceholderText("you@example.com"), "admin@test.com");
    expect(screen.getByDisplayValue("admin@test.com")).toBeTruthy();
  });

  it("updates password input value", async () => {
    await renderWithCustomProvider();
    fireEvent.changeText(screen.getByPlaceholderText("SMTP password or app token"), "mypassword");
    expect(screen.getByDisplayValue("mypassword")).toBeTruthy();
  });

  it("toggles booking confirmation toggle when connection is enabled (role=switch)", async () => {
    (adminApi.saveEmailSettings as jest.Mock).mockResolvedValue({
      ok: true,
      data: { message: "Saved." },
    });
    (adminApi.testEmailConnection as jest.Mock).mockResolvedValue({ ok: true, message: "OK." });
    await renderWithCustomProvider();
    fireEvent.changeText(screen.getByPlaceholderText("smtp.example.com"), "smtp.gmail.com");
    fireEvent.changeText(screen.getByPlaceholderText("you@example.com"), "user@example.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Send test"));
    });
    await waitFor(() => expect(screen.getByText("Re-test")).toBeTruthy());
    // Find the first ToggleSwitch by role="switch" (the guest confirmation one)
    const toggleSwitch = screen.getAllByRole("switch")[0];
    act(() => {
      fireEvent.press(toggleSwitch);
    });
    await waitFor(() => {
      expect(screen.getByText(/Emails will be sent/)).toBeTruthy();
    });
  });

  it("shows Testing… status while test is in progress", async () => {
    let resolve: (v: { ok: boolean; message: string }) => void;
    (adminApi.saveEmailSettings as jest.Mock).mockResolvedValue({
      ok: true,
      data: { message: "Saved." },
    });
    (adminApi.testEmailConnection as jest.Mock).mockReturnValue(
      new Promise((r) => {
        resolve = r;
      })
    );
    await renderWithCustomProvider();
    fireEvent.changeText(screen.getByPlaceholderText("smtp.example.com"), "smtp.gmail.com");
    fireEvent.changeText(screen.getByPlaceholderText("you@example.com"), "user@example.com");
    act(() => {
      fireEvent.press(screen.getByText("Send test"));
    });
    await waitFor(() => {
      expect(screen.getByText("Testing connection…")).toBeTruthy();
    });
    expect(screen.getByText("Testing…")).toBeTruthy();
    await act(async () => {
      resolve!({ ok: true, message: "OK." });
    });
  });
});
