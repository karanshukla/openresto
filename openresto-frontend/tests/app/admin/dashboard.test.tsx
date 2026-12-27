/**
 * @jest-environment ./jest-mocks/jsdomEnvironment.js
 */
import React from "react";
import { Platform } from "react-native";
import { screen, waitFor, fireEvent, within } from "@testing-library/react-native";
import AdminDashboardScreen from "@/app/admin/dashboard";
import {
  getAdminDashboardStats,
  AdminDashboardStats,
  extendRestaurantBookings,
  pauseRestaurantBookings,
} from "@/api/admin";
import { renderWithProviders } from "@/tests/helpers/renderWithProviders";
import { useAdminPhone } from "@/hooks/use-admin-phone";

jest.mock("@/api/admin");
jest.mock("@/components/admin/bookings/BookingDetailPopup", () => {
  const { View, Pressable, Text } = require("react-native");
  return {
    BookingDetailPopup: ({ bookingId, onClose, onMutated }: any) => {
      if (!bookingId) return null;
      return (
        <View testID="booking-detail-popup">
          <Pressable testID="booking-popup-close" onPress={onClose}>
            <Text>Close Popup</Text>
          </Pressable>
          <Pressable testID="booking-popup-mutate" onPress={onMutated}>
            <Text>Mutate Booking</Text>
          </Pressable>
        </View>
      );
    },
  };
});
const mockPush = jest.fn();
jest.mock("@/hooks/use-admin-phone", () => ({ useAdminPhone: jest.fn() }));

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
  Stack: { Screen: () => null },
}));

const mockStats: AdminDashboardStats = {
  todayCount: 5,
  activeHoldsCount: 3,
  locations: [
    { id: 1, name: "Resto A", timezone: "UTC", activeBookingsCount: 2 },
    { id: 2, name: "Resto B", timezone: "UTC", activeBookingsCount: 0 },
  ],
  noShowCount: 0,
  scheduleConflictsCount: 0,
  scheduleConflictLocationIds: [],
  pacing: [],
  upcomingDays: [{ date: "2026-03-14", bookings: 12, guests: 40 }],
  todayGuests: 100,
  stillToCome: 4,
  occupancyData: [10, 20, 30, 40, 50, 60, 70],
  occupancyCounts: [1, 2, 3, 4, 5, 6, 12],
  occupancyDates: Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return d.toISOString().slice(0, 10);
  }),
  recentBookings: [
    {
      id: 10,
      date: new Date().toISOString(),
      seats: 4,
      customerEmail: "today@test.com",
      restaurantName: "Resto A",
      bookingRef: "ABC123",
    },
  ],
};

jest.setTimeout(15000);

describe("AdminDashboardScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useAdminPhone as jest.Mock).mockReturnValue(false);
    (getAdminDashboardStats as jest.Mock).mockResolvedValue(mockStats);
  });

  it("renders metrics and recent bookings after loading", async () => {
    const { queryByTestId } = renderWithProviders(<AdminDashboardScreen />);

    await waitFor(() => expect(queryByTestId("dashboard-spinner")).toBeNull());

    expect(screen.getByText("today@test.com")).toBeTruthy();
    // "5" appears both as the Today's Bookings metric and as an occupancy count label,
    // so assert presence (not uniqueness) here.
    expect(screen.getAllByText("5").length).toBeGreaterThan(0);
    expect(screen.getByText("100")).toBeTruthy();
    expect(screen.getByText("4 still to come")).toBeTruthy();
  });

  it("names today's no-shows under today's bookings once there are any", async () => {
    (getAdminDashboardStats as jest.Mock).mockResolvedValue({ ...mockStats, noShowCount: 2 });
    const { queryByTestId } = renderWithProviders(<AdminDashboardScreen />);

    await waitFor(() => expect(queryByTestId("dashboard-spinner")).toBeNull());

    expect(screen.getByText("2 no-shows today")).toBeTruthy();
    expect(screen.queryByText("4 still to come")).toBeNull();
  });

  it("renders empty state when there are no recent bookings", async () => {
    (getAdminDashboardStats as jest.Mock).mockResolvedValue({
      ...mockStats,
      recentBookings: [],
    });

    const { queryByTestId } = renderWithProviders(<AdminDashboardScreen />);

    await waitFor(() => expect(queryByTestId("dashboard-spinner")).toBeNull());

    expect(screen.getByText("No upcoming bookings for today.")).toBeTruthy();
  });

  it("navigates to bookings list on View all press", async () => {
    const { queryByTestId } = renderWithProviders(<AdminDashboardScreen />);
    await waitFor(() => expect(queryByTestId("dashboard-spinner")).toBeNull());
    await waitFor(() => screen.getByText("View all →"));

    fireEvent.press(screen.getByText("View all →"));

    expect(mockPush).toHaveBeenCalledWith("/admin/bookings");
  });

  it("shows Due for a sitting under way that nobody has checked in (via StatusBadge)", async () => {
    const now = Date.now();
    (getAdminDashboardStats as jest.Mock).mockResolvedValue({
      ...mockStats,
      recentBookings: [
        {
          id: 1,
          // started 30 min ago, still Booked → StatusBadge renders "Due"
          date: new Date(now - 30 * 60 * 1000).toISOString(),
          endTime: new Date(now + 30 * 60 * 1000).toISOString(),
          seats: 2,
          customerEmail: "active@test.com",
          restaurantName: "Resto A",
          bookingRef: "X1",
          isCancelled: false,
        },
      ],
    });

    const { queryByTestId } = renderWithProviders(<AdminDashboardScreen />);
    await waitFor(() => expect(queryByTestId("dashboard-spinner")).toBeNull());

    expect(screen.getByText("Due")).toBeTruthy();
    expect(screen.queryByText("Seated")).toBeNull();
  });

  it("shows Scheduled badge for a future booking (via StatusBadge)", async () => {
    const now = Date.now();
    (getAdminDashboardStats as jest.Mock).mockResolvedValue({
      ...mockStats,
      recentBookings: [
        {
          id: 2,
          // starts in 2 hours → diffMins = 120 → StatusBadge renders "Scheduled"
          date: new Date(now + 2 * 60 * 60 * 1000).toISOString(),
          seats: 2,
          customerEmail: "upcoming@test.com",
          restaurantName: "Resto A",
          bookingRef: "X2",
          isCancelled: false,
        },
      ],
    });

    const { queryByTestId } = renderWithProviders(<AdminDashboardScreen />);
    await waitFor(() => expect(queryByTestId("dashboard-spinner")).toBeNull());

    expect(screen.getByText("Scheduled")).toBeTruthy();
  });

  it("shows Cancelled badge for a cancelled booking", async () => {
    const now = Date.now();
    (getAdminDashboardStats as jest.Mock).mockResolvedValue({
      ...mockStats,
      recentBookings: [
        {
          id: 3,
          date: new Date(now + 60 * 60 * 1000).toISOString(),
          seats: 2,
          customerEmail: "cancelled@test.com",
          restaurantName: "Resto A",
          bookingRef: "X3",
          isCancelled: true,
        },
      ],
    });

    const { queryByTestId } = renderWithProviders(<AdminDashboardScreen />);
    await waitFor(() => expect(queryByTestId("dashboard-spinner")).toBeNull());

    expect(screen.getByText("Cancelled")).toBeTruthy();
  });

  it("shows Unmarked for a past sitting with no recorded status (via StatusBadge)", async () => {
    const now = Date.now();
    (getAdminDashboardStats as jest.Mock).mockResolvedValue({
      ...mockStats,
      recentBookings: [
        {
          id: 4,
          // ended 2 hours ago, still Booked → StatusBadge renders "Unmarked"
          date: new Date(now - 3 * 60 * 60 * 1000).toISOString(),
          endTime: new Date(now - 2 * 60 * 60 * 1000).toISOString(),
          seats: 2,
          customerEmail: "past@test.com",
          restaurantName: "Resto A",
          bookingRef: "X4",
          isCancelled: false,
        },
      ],
    });

    const { queryByTestId } = renderWithProviders(<AdminDashboardScreen />);
    await waitFor(() => expect(queryByTestId("dashboard-spinner")).toBeNull());

    expect(screen.getByText("Unmarked")).toBeTruthy();
    expect(screen.queryByText("Cancelled")).toBeNull();
  });

  it("opens Bookings on the upcoming day that was pressed", async () => {
    renderWithProviders(<AdminDashboardScreen />);
    fireEvent.press(await screen.findByLabelText(/12 bookings/));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/admin/bookings",
      params: { date: "2026-03-14" },
    });
  });

  it("opens the new booking form from the header", async () => {
    const { queryByTestId } = renderWithProviders(<AdminDashboardScreen />);
    await waitFor(() => expect(queryByTestId("dashboard-spinner")).toBeNull());
    await waitFor(() => screen.getByText("New Booking"));

    fireEvent.press(screen.getByText("New Booking"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/admin/bookings",
      params: { create: "1" },
    });
  });

  it("does not crash when pressing a booking item", async () => {
    const { queryByTestId } = renderWithProviders(<AdminDashboardScreen />);
    await waitFor(() => expect(queryByTestId("dashboard-spinner")).toBeNull());
    await waitFor(() => screen.getByText("today@test.com"));

    expect(() => fireEvent.press(screen.getByText("today@test.com"))).not.toThrow();
  });

  it("does not crash when stats resolves to null", async () => {
    (getAdminDashboardStats as jest.Mock).mockResolvedValue(null);

    const { queryByTestId } = renderWithProviders(<AdminDashboardScreen />);

    await waitFor(() => expect(queryByTestId("dashboard-spinner")).toBeNull());
  });

  it("calls BookingDetailPopup onClose callback (line 255)", async () => {
    const { queryByTestId } = renderWithProviders(<AdminDashboardScreen />);
    await waitFor(() => expect(queryByTestId("dashboard-spinner")).toBeNull());
    await waitFor(() => screen.getByText("today@test.com"));
    fireEvent.press(screen.getByText("today@test.com"));
    await waitFor(() => expect(screen.getByTestId("booking-detail-popup")).toBeTruthy());
    fireEvent.press(screen.getByTestId("booking-popup-close"));
    await waitFor(() => expect(screen.queryByTestId("booking-detail-popup")).toBeNull());
  });

  it("re-fetches dashboard stats when a booking is mutated in the detail popup", async () => {
    const { queryByTestId } = renderWithProviders(<AdminDashboardScreen />);
    await waitFor(() => expect(queryByTestId("dashboard-spinner")).toBeNull());
    await waitFor(() => screen.getByText("today@test.com"));
    expect(getAdminDashboardStats).toHaveBeenCalledTimes(1);

    fireEvent.press(screen.getByText("today@test.com"));
    await waitFor(() => expect(screen.getByTestId("booking-detail-popup")).toBeTruthy());
    fireEvent.press(screen.getByTestId("booking-popup-mutate"));

    await waitFor(() => expect(getAdminDashboardStats).toHaveBeenCalledTimes(2));
  });

  describe("service controls", () => {
    const until = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    afterEach(() => jest.restoreAllMocks());

    beforeEach(() => {
      (pauseRestaurantBookings as jest.Mock).mockResolvedValue({
        ok: true,
        bookingsPausedUntil: until,
      });
      (extendRestaurantBookings as jest.Mock).mockResolvedValue({
        ok: true,
        extendedBookings: [{ id: 1, endTime: until }],
        overruns: [],
        skippedCount: 0,
      });
    });

    it("pauses only the location whose button was pressed, without opening anything", async () => {
      renderWithProviders(<AdminDashboardScreen />);
      fireEvent.press(await screen.findByLabelText("Pause bookings at Resto B for 1 hour"));

      expect(await screen.findByLabelText("Resume bookings at Resto B")).toBeTruthy();
      expect(screen.getByLabelText("Pause bookings at Resto A for 1 hour")).toBeTruthy();
      expect(pauseRestaurantBookings).toHaveBeenCalledWith(2, 60);

      fireEvent.press(screen.getByTestId("undo-bar-dismiss"));
      expect(screen.queryByTestId("undo-bar")).toBeNull();
    });

    it("re-reads the bookings after extending them", async () => {
      renderWithProviders(<AdminDashboardScreen />);
      fireEvent.press(
        await screen.findByLabelText("Extend bookings in progress at Resto A by 1 hour")
      );

      expect(await screen.findByTestId("undo-bar-undo")).toBeTruthy();
      expect(getAdminDashboardStats).toHaveBeenCalledTimes(2);
    });

    it("collapses, says what is still paused, and stays collapsed on the next visit", async () => {
      // Storage only persists on web, the one platform the admin ships on.
      jest.replaceProperty(Platform, "OS", "web");
      localStorage.clear();
      const first = renderWithProviders(<AdminDashboardScreen />);
      fireEvent.press(await screen.findByLabelText("Pause bookings at Resto B for 1 hour"));
      await screen.findByLabelText("Resume bookings at Resto B");
      const toggle = screen.getByTestId("service-card-toggle");
      expect(within(toggle).queryByText(/Resto B/)).toBeNull();

      fireEvent.press(toggle);
      expect(screen.queryByTestId("service-card-rows")).toBeNull();
      expect(within(toggle).getByText(/^Resto B: Paused until/)).toBeTruthy();

      first.unmount();
      renderWithProviders(<AdminDashboardScreen />);
      const reopened = await screen.findByTestId("service-card-toggle");
      expect(screen.queryByTestId("service-card-rows")).toBeNull();

      fireEvent.press(reopened);
      expect(screen.getByTestId("service-card-rows")).toBeTruthy();
    });
  });

  it("keeps to today and the days ahead on a phone", async () => {
    (useAdminPhone as jest.Mock).mockReturnValue(true);
    renderWithProviders(<AdminDashboardScreen />);

    expect(await screen.findByText("today@test.com")).toBeTruthy();
    expect(screen.getByTestId("upcoming-days-card")).toBeTruthy();
    expect(screen.queryByText("Active Holds")).toBeNull();
    expect(screen.queryByText("Last 7 days")).toBeNull();
  });
});
