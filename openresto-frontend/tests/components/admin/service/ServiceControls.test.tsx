import React, { useState } from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import {
  ServiceControls,
  type ServiceLocation,
  type ServiceNotice,
} from "@/components/admin/service/ServiceControls";
import * as adminApi from "@/api/admin";
import { renderWithProviders } from "@/tests/helpers/renderWithProviders";

jest.mock("@/utils/haptics", () => ({
  haptics: { selection: jest.fn(), press: jest.fn(), outcome: jest.fn() },
}));
jest.mock("@/api/admin", () => ({
  PAUSE_REST_OF_TODAY: "endOfService",
  pauseRestaurantBookings: jest.fn(),
  unpauseRestaurantBookings: jest.fn(),
  extendRestaurantBookings: jest.fn(),
  undoExtendRestaurantBookings: jest.fn(),
}));

const mockPause = adminApi.pauseRestaurantBookings as jest.Mock;
const mockUnpause = adminApi.unpauseRestaurantBookings as jest.Mock;
const mockExtend = adminApi.extendRestaurantBookings as jest.Mock;
const mockUndoExtend = adminApi.undoExtendRestaurantBookings as jest.Mock;

const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const BOOKINGS = [
  { id: 1, endTime: "2026-11-05T20:00:00Z" },
  { id: 2, endTime: "2026-11-05T20:30:00Z" },
];
const extended = (over = {}) => ({
  ok: true,
  extendedBookings: BOOKINGS,
  overruns: [],
  skippedCount: 0,
  ...over,
});

const notices: ServiceNotice[] = [];
const lastNotice = () => notices[notices.length - 1];
const onExtended = jest.fn();

function Harness({
  initial,
  layout,
}: {
  initial: ServiceLocation;
  layout?: "card" | "row" | "bar";
}) {
  const [location, setLocation] = useState(initial);
  return (
    <ServiceControls
      location={location}
      layout={layout}
      onPausedUntilChange={(bookingsPausedUntil) =>
        setLocation((prev) => ({ ...prev, bookingsPausedUntil }))
      }
      onExtended={onExtended}
      onNotice={(notice) => notices.push(notice)}
    />
  );
}

const show = (over: Partial<ServiceLocation> = {}, layout?: "card" | "row" | "bar") =>
  renderWithProviders(
    <Harness
      layout={layout}
      initial={{ id: 1, name: "Flagship", timezone: "UTC", activeBookingsCount: 2, ...over }}
    />
  );

const press = (label: string) =>
  act(async () => void fireEvent.press(screen.getByLabelText(label)));
const undo = () => act(async () => lastNotice().undo!());

const PAUSE_HOUR = "Pause bookings at Flagship for 1 hour";
const PAUSE_REST = "Pause bookings at Flagship for the rest of today";
const ADD_HOUR = "Pause bookings at Flagship for 1 more hour";
const RESUME = "Resume bookings at Flagship";
const EXTEND_30 = "Extend bookings in progress at Flagship by 30 minutes";
const EXTEND_60 = "Extend bookings in progress at Flagship by 1 hour";

describe("ServiceControls", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    notices.length = 0;
    mockPause.mockImplementation(async (_id: number, duration: number | string) => ({
      ok: true,
      bookingsPausedUntil: inMinutes(typeof duration === "number" ? duration : 300),
    }));
    mockUnpause.mockResolvedValue(true);
    mockExtend.mockResolvedValue(extended());
    mockUndoExtend.mockResolvedValue(2);
  });

  it("pauses for an hour in one press, and undo resumes", async () => {
    show();
    await press(PAUSE_HOUR);

    expect(mockPause).toHaveBeenCalledWith(1, 60);
    expect(screen.getByTestId("service-pause-status")).toHaveTextContent(/^Paused until /);
    expect(lastNotice().message).toMatch(/^Flagship: bookings paused until /);

    await undo();
    expect(mockUnpause).toHaveBeenCalledWith(1);
    expect(screen.getByLabelText(PAUSE_HOUR)).toBeTruthy();
    expect(lastNotice()).toEqual({ message: "Undone" });
  });

  it("pauses for the rest of today in one press", async () => {
    show();
    await press(PAUSE_REST);
    expect(mockPause).toHaveBeenCalledWith(1, "endOfService");
  });

  it("adds an hour to the time left on a pause, and undo puts the old end back", async () => {
    show({ bookingsPausedUntil: inMinutes(20) });
    await press(ADD_HOUR);
    expect(mockPause).toHaveBeenLastCalledWith(1, 80);

    await undo();
    expect(mockPause).toHaveBeenLastCalledWith(1, 20);
    expect(mockUnpause).not.toHaveBeenCalled();
  });

  it("resumes in one press, and undo pauses until the same time again", async () => {
    show({ bookingsPausedUntil: inMinutes(45) });
    await press(RESUME);
    expect(lastNotice().message).toBe("Flagship: taking bookings again");
    expect(screen.getByLabelText(PAUSE_HOUR)).toBeTruthy();

    await undo();
    expect(mockPause).toHaveBeenCalledWith(1, 45);
    expect(screen.getByLabelText(RESUME)).toBeTruthy();
  });

  it.each([
    [EXTEND_30, 30],
    [EXTEND_60, 60],
  ])("%s takes one press, and undo sends back what was extended", async (label, minutes) => {
    show();
    await press(label);
    expect(mockExtend).toHaveBeenCalledWith(1, minutes);
    expect(lastNotice().message).toBe(`Flagship: 2 bookings extended by ${minutes} min`);

    await undo();
    expect(mockUndoExtend).toHaveBeenCalledWith(1, minutes, BOOKINGS);
    expect(lastNotice().message).toBe("Undone");
    expect(onExtended).toHaveBeenCalledTimes(2);
  });

  it("says when an undo could not reach every booking", async () => {
    mockUndoExtend.mockResolvedValue(1);
    show();
    await press(EXTEND_60);
    await undo();
    expect(lastNotice().message).toBe("Undone for 1 of 2 bookings. The others have changed since.");
  });

  it("names the tables that run into their next booking and counts the skipped, until dismissed", async () => {
    mockExtend.mockResolvedValue(
      extended({
        overruns: [
          {
            bookingId: 1,
            tableName: "T1",
            nextBookingId: 8,
            nextBookingAt: "2026-11-05T20:15:00Z",
          },
          {
            bookingId: 2,
            tableName: null,
            nextBookingId: 9,
            nextBookingAt: "2026-11-05T21:00:00Z",
          },
        ],
        skippedCount: 1,
      })
    );
    show();
    await press(EXTEND_60);

    expect(
      screen.getByText(/next booking: T1 \(8:15 PM\), Unnamed table \(9:00 PM\)$/)
    ).toBeTruthy();
    expect(screen.getByText(/^1 booking is at the 24-hour limit/)).toBeTruthy();

    fireEvent.press(screen.getByTestId("service-outcome-dismiss"));
    expect(screen.queryByTestId("service-outcome")).toBeNull();
  });

  it("offers no undo when nothing was extended", async () => {
    mockExtend.mockResolvedValue(extended({ extendedBookings: [] }));
    show();
    await press(EXTEND_60);
    expect(lastNotice()).toEqual({ message: "Flagship: no bookings were extended" });
  });

  it("holds the extend buttons when nothing is in progress", async () => {
    show({ activeBookingsCount: undefined, timezone: undefined });
    expect(screen.getByText("No bookings in progress")).toBeTruthy();
    fireEvent.press(screen.getByLabelText(EXTEND_60));
    expect(mockExtend).not.toHaveBeenCalled();
  });

  it("reads overrun times in UTC when the location sends no timezone", async () => {
    mockExtend.mockResolvedValue(
      extended({
        overruns: [
          {
            bookingId: 1,
            tableName: "T1",
            nextBookingId: 8,
            nextBookingAt: "2026-11-05T20:15:00Z",
          },
        ],
      })
    );
    show({ timezone: undefined });
    await press(EXTEND_60);
    expect(screen.getByText(/T1 \(8:15 PM\)/)).toBeTruthy();
  });

  it("leaves out the name and count on a screen about one location", () => {
    show({}, "bar");
    expect(screen.queryByText("Flagship")).toBeNull();
    expect(screen.queryByText("2 bookings in progress")).toBeNull();
  });

  it("acts the same from a list row", async () => {
    show({}, "row");
    expect(screen.getByText("Flagship")).toBeTruthy();
    await press(PAUSE_HOUR);
    await press(RESUME);
    expect(mockPause).toHaveBeenCalledWith(1, 60);
    expect(mockUnpause).toHaveBeenCalledWith(1);
  });

  it("goes back to the pause buttons when the pause runs out", async () => {
    show({ bookingsPausedUntil: new Date(Date.now() + 80).toISOString() });
    expect(screen.getByLabelText(RESUME)).toBeTruthy();
    await waitFor(() => expect(screen.getByLabelText(PAUSE_HOUR)).toBeTruthy(), { timeout: 2000 });
  });

  it("goes back to the pause buttons when the timer fires before the pause has ended", () => {
    jest.useFakeTimers();
    try {
      const start = Date.now();
      show({ bookingsPausedUntil: new Date(start + 100).toISOString() });

      jest.setSystemTime(start - 1);
      act(() => jest.advanceTimersByTime(100));
      expect(screen.getByLabelText(RESUME)).toBeTruthy();

      act(() => jest.advanceTimersByTime(1));
      expect(screen.getByLabelText(PAUSE_HOUR)).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  describe("says a failure on the row", () => {
    const error = () => screen.getByTestId("service-error").props.children;

    it("pausing", async () => {
      mockPause.mockResolvedValue({ ok: false });
      show();
      await press(PAUSE_HOUR);
      expect(error()).toBe("Couldn't pause bookings. Please try again.");
      expect(notices).toEqual([]);
    });

    it("pausing after the last service", async () => {
      mockPause.mockResolvedValue({ ok: false, code: "restaurant.no_service_left_today" });
      show();
      await press(PAUSE_REST);
      expect(error()).toBe("No service left today to pause.");
    });

    it("resuming, which stays paused", async () => {
      mockUnpause.mockResolvedValue(false);
      show({ bookingsPausedUntil: inMinutes(45) });
      await press(RESUME);
      expect(error()).toBe("Couldn't resume bookings. Please try again.");
      expect(screen.getByLabelText(RESUME)).toBeTruthy();
    });

    it("extending", async () => {
      mockExtend.mockResolvedValue({ ...extended(), ok: false });
      show();
      await press(EXTEND_60);
      expect(error()).toBe("Couldn't extend bookings. Please try again.");
    });

    it("undoing a pause", async () => {
      show();
      await press(PAUSE_HOUR);
      mockUnpause.mockResolvedValue(false);
      await undo();
      expect(error()).toBe("Couldn't undo that. Please try again.");
    });

    it("undoing an extension", async () => {
      mockUndoExtend.mockResolvedValue(null);
      show();
      await press(EXTEND_60);
      await undo();
      expect(error()).toBe("Couldn't undo that. Please try again.");
    });
  });
});
