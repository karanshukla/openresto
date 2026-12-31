import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import BookingCaptcha from "@/components/booking/BookingCaptcha.native";

jest.mock("@/hooks/use-app-theme", () => ({
  useAppTheme: () => ({
    isDark: false,
    colors: { card: "#fff", border: "#ddd", error: "#d00" },
    primaryColor: "#c2562b",
  }),
}));

jest.mock("@/utils/haptics", () => ({
  haptics: { selection: jest.fn() },
}));

describe("BookingCaptcha (native)", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it("fetches a challenge, solves it, redeems it, and reports the token", async () => {
    const mockFetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          challenge: { c: 1, s: 16, d: 1 },
          token: "native-challenge-token",
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          token: "verified-token-123",
          expires: Date.now() + 60_000,
        }),
      });
    global.fetch = mockFetch as unknown as typeof fetch;

    const onTokenChange = jest.fn();
    const { getByRole, rerender } = render(
      <BookingCaptcha onTokenChange={onTokenChange} resetKey={0} />
    );

    fireEvent.press(getByRole("checkbox"));

    await waitFor(() => {
      expect(onTokenChange).toHaveBeenCalledWith("verified-token-123");
    });

    expect(mockFetch).toHaveBeenCalledTimes(2);

    rerender(<BookingCaptcha onTokenChange={onTokenChange} resetKey={1} />);
    await waitFor(() => {
      expect(onTokenChange).toHaveBeenCalledWith(null);
    });
  });

  it("shows an error state and clears the token when the server rejects verification", async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: false,
      json: async () => ({}),
    }) as unknown as typeof fetch;

    const onTokenChange = jest.fn();
    const { getByRole, getByText } = render(
      <BookingCaptcha onTokenChange={onTokenChange} resetKey={0} />
    );

    fireEvent.press(getByRole("checkbox"));

    await waitFor(() => {
      expect(getByText("Verification failed. Tap to retry.")).toBeTruthy();
    });
    expect(onTokenChange).toHaveBeenCalledWith(null);
  });
});
