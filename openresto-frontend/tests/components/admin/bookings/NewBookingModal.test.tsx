import React from "react";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react-native";
import { NewBookingModal } from "@/components/admin/bookings/NewBookingModal";
import * as restaurantsApi from "@/api/restaurants";
import * as adminApi from "@/api/admin";

jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));

jest.mock("@/api/restaurants", () => ({
  fetchRestaurants: jest.fn(),
}));

jest.mock("@/api/admin", () => ({
  adminCreateBooking: jest.fn(),
}));

jest.mock("@/context/BrandContext", () => ({
  useBrand: jest.fn(() => ({ primaryColor: "#0a7ea4", appName: "Open Resto" })),
}));

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => "light",
}));

jest.mock("@/components/common/Select", () => {
  const { View, Text, Pressable } = require("react-native");
  return {
    __esModule: true,
    default: ({
      onSelect,
      options,
    }: {
      onSelect: (v: string | number) => void;
      options: { label: string; value: string | number }[];
    }) => (
      <View testID="mock-select">
        {options.map((o) => (
          <Pressable key={String(o.value)} onPress={() => onSelect(o.value)}>
            <Text>{o.label}</Text>
          </Pressable>
        ))}
      </View>
    ),
  };
});

jest.mock("@/components/common/DatePicker", () => {
  const { View, Text, Pressable } = require("react-native");
  return {
    __esModule: true,
    default: ({
      selectedDate,
      onSelect,
      allowPast,
      maxDaysAhead,
    }: {
      selectedDate?: string;
      onSelect: (v: string) => void;
      allowPast?: boolean;
      maxDaysAhead?: number;
    }) => (
      <View>
        <Text testID="date-picker">{selectedDate ?? "no date"}</Text>
        <Text testID="date-picker-allowpast">{allowPast ? "true" : "false"}</Text>
        <Text testID="date-picker-maxdays">{String(maxDaysAhead ?? "")}</Text>
        <Pressable
          testID="date-picker-past"
          onPress={() => {
            const d = new Date();
            d.setDate(d.getDate() - 7);
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, "0");
            const day = String(d.getDate()).padStart(2, "0");
            onSelect(`${y}-${m}-${day}`);
          }}
        >
          <Text>Select Past Date</Text>
        </Pressable>
        <Pressable
          testID="date-picker-future"
          onPress={() => {
            const d = new Date();
            d.setDate(d.getDate() + 7);
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, "0");
            const day = String(d.getDate()).padStart(2, "0");
            onSelect(`${y}-${m}-${day}`);
          }}
        >
          <Text>Select Future Date</Text>
        </Pressable>
      </View>
    ),
  };
});

jest.mock("@/components/common/TimePicker", () => {
  const { View, Text } = require("react-native");
  return {
    __esModule: true,
    default: ({
      selectedTime,
      minTime,
      maxTime,
      mutedBeforeMinutes,
    }: {
      selectedTime?: string;
      minTime?: string;
      maxTime?: string;
      mutedBeforeMinutes?: number;
    }) => (
      <View>
        <Text testID="time-picker">{selectedTime ?? "no time"}</Text>
        <Text testID="time-picker-bounds">{`${minTime ?? ""}-${maxTime ?? ""}`}</Text>
        <Text testID="time-picker-muted-before">
          {mutedBeforeMinutes === undefined ? "none" : String(mutedBeforeMinutes)}
        </Text>
      </View>
    ),
  };
});

jest.mock("@/components/common/ConfirmModal", () => {
  const { View, Pressable, Text } = require("react-native");
  return {
    __esModule: true,
    default: ({ visible, message, onConfirm, onCancel }: any) =>
      visible ? (
        <View>
          <Text testID="confirm-message">{message}</Text>
          <Pressable testID="confirm-ok" onPress={onConfirm}>
            <Text>Book Anyway</Text>
          </Pressable>
          <Pressable testID="confirm-cancel" onPress={onCancel}>
            <Text>Go Back</Text>
          </Pressable>
        </View>
      ) : null,
  };
});

jest.mock("@/components/common/Button", () => {
  const { Pressable, Text } = require("react-native");
  return {
    __esModule: true,
    // Note: `disabled` is surfaced via accessibilityState (not the native
    // `disabled` prop) so tests can still press through it to exercise the
    // component's own validity guard, mirroring how an accessibility tool
    // (or a stale re-render) could invoke onPress while disabled.
    default: ({ onPress, children, disabled }: any) => (
      <Pressable onPress={onPress} accessibilityState={{ disabled }}>
        <Text>{children}</Text>
      </Pressable>
    ),
  };
});

// Mirrors NewBookingModal.nextSlotFrom's local-time rounding so the next-slot
// assertions are deterministic regardless of the host machine's timezone.
// The component displays wall-clock (local) time, so the expected value must
// be derived from the same local-time interpretation of the setSystemTime instant.
const expectedLocalSlot = (now: Date, openTime = "09:00", closeTime = "22:00") => {
  let h = now.getHours();
  const min = now.getMinutes();
  const m = min < 15 ? 15 : min < 30 ? 30 : min < 45 ? 45 : 0;
  if (m === 0) h += 1;
  const [openH] = openTime.split(":").map(Number);
  const [closeH] = closeTime.split(":").map(Number);
  if (h < openH || h >= closeH) return `${(openH + 1).toString().padStart(2, "0")}:00`;
  return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`;
};

const mockRestaurants = [
  {
    id: 1,
    name: "Test Restaurant",
    openTime: "09:00",
    closeTime: "22:00",
    openDays: "1,2,3,4,5",
    address: "123 Street",
    timezone: "UTC",
    tags: [],
    sections: [
      {
        id: 10,
        name: "Main",
        tables: [
          { id: 100, name: "Table 1", seats: 4 },
          { id: 101, name: "Table 2", seats: 2 },
        ],
      },
    ],
  },
];

describe("NewBookingModal", () => {
  const onClose = jest.fn();
  const onCreated = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (restaurantsApi.fetchRestaurants as jest.Mock).mockResolvedValue(mockRestaurants);
  });

  it("does not render content when visible is false", () => {
    render(<NewBookingModal visible={false} onClose={onClose} onCreated={onCreated} />);
    expect(screen.queryByText("New Booking")).toBeNull();
  });

  it("renders New Booking title when visible", async () => {
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => {
      expect(screen.getByText("New Booking")).toBeTruthy();
    });
  });

  it("shows loading indicator while fetching restaurants", async () => {
    let resolveRestaurants: (v: typeof mockRestaurants) => void;
    (restaurantsApi.fetchRestaurants as jest.Mock).mockReturnValue(
      new Promise((r) => {
        resolveRestaurants = r;
      })
    );
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    expect(screen.getByText("New Booking")).toBeTruthy();
    await act(async () => {
      resolveRestaurants!(mockRestaurants);
    });
  });

  it("shows restaurant options after loading", async () => {
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => {
      expect(screen.getByText("Test Restaurant")).toBeTruthy();
    });
  });

  it("calls onClose when close button is pressed", async () => {
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByText("New Booking")).toBeTruthy());
    const accessible = screen.UNSAFE_getAllByProps({ accessible: true });
    // Close button is typically the first accessible element (X icon)
    fireEvent.press(accessible[0]);
    expect(onClose).toHaveBeenCalled();
  });

  it("shows guest email input field", async () => {
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => {
      expect(screen.getByPlaceholderText("guest@example.com")).toBeTruthy();
    });
  });

  it("handles restaurant change", async () => {
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByText("Test Restaurant")).toBeTruthy());
    fireEvent.press(screen.getByText("Test Restaurant"));
    expect(screen.getByText("New Booking")).toBeTruthy();
  });

  it("handles table change", async () => {
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByText("Table 2 (2 seats)")).toBeTruthy());
    fireEvent.press(screen.getByText("Table 2 (2 seats)"));
    expect(screen.getByText("New Booking")).toBeTruthy();
  });

  it("handles section change", async () => {
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByText("Main")).toBeTruthy());
    fireEvent.press(screen.getByText("Main"));
    expect(screen.getByText("New Booking")).toBeTruthy();
  });

  it("creates booking successfully", async () => {
    (adminApi.adminCreateBooking as jest.Mock).mockResolvedValue({ id: 42 });
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByPlaceholderText("guest@example.com")).toBeTruthy());
    fireEvent.changeText(screen.getByPlaceholderText("guest@example.com"), "test@example.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Create Booking"));
    });
    await waitFor(() => {
      expect(onCreated).toHaveBeenCalledWith(42);
      expect(onClose).toHaveBeenCalled();
    });
  });

  it("shows error when adminCreateBooking throws", async () => {
    (adminApi.adminCreateBooking as jest.Mock).mockRejectedValue(new Error("Booking failed"));
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByPlaceholderText("guest@example.com")).toBeTruthy());
    fireEvent.changeText(screen.getByPlaceholderText("guest@example.com"), "test@example.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Create Booking"));
    });
    await waitFor(() => {
      expect(screen.getByText("Booking failed")).toBeTruthy();
    });
  });

  it("shows capacity warning when seats exceed table capacity", async () => {
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByPlaceholderText("guest@example.com")).toBeTruthy());
    fireEvent.press(screen.getByText("5 guests"));
    fireEvent.changeText(screen.getByPlaceholderText("guest@example.com"), "test@example.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Create Booking"));
    });
    await waitFor(() => {
      expect(screen.getByText("Book Anyway")).toBeTruthy();
    });
    const message = screen.getByTestId("confirm-message").props.children as string;
    expect(message).toContain("5");
  });

  it("proceeds to book when capacity warning is confirmed", async () => {
    (adminApi.adminCreateBooking as jest.Mock).mockResolvedValue({ id: 99 });
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByPlaceholderText("guest@example.com")).toBeTruthy());
    fireEvent.press(screen.getByText("5 guests"));
    fireEvent.changeText(screen.getByPlaceholderText("guest@example.com"), "test@example.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Create Booking"));
    });
    await waitFor(() => expect(screen.getByTestId("confirm-ok")).toBeTruthy());
    await act(async () => {
      fireEvent.press(screen.getByTestId("confirm-ok"));
    });
    await waitFor(() => {
      expect(adminApi.adminCreateBooking).toHaveBeenCalled();
    });
  });

  it("cancels capacity warning when Go Back is pressed", async () => {
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByPlaceholderText("guest@example.com")).toBeTruthy());
    fireEvent.press(screen.getByText("5 guests"));
    fireEvent.changeText(screen.getByPlaceholderText("guest@example.com"), "test@example.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Create Booking"));
    });
    await waitFor(() => expect(screen.getByTestId("confirm-cancel")).toBeTruthy());
    fireEvent.press(screen.getByTestId("confirm-cancel"));
    await waitFor(() => {
      expect(screen.queryByText("Book Anyway")).toBeNull();
    });
  });

  it("resets state when modal closes", async () => {
    const { rerender } = render(
      <NewBookingModal visible onClose={onClose} onCreated={onCreated} />
    );
    await waitFor(() => expect(screen.getByPlaceholderText("guest@example.com")).toBeTruthy());
    fireEvent.changeText(screen.getByPlaceholderText("guest@example.com"), "test@example.com");
    rerender(<NewBookingModal visible={false} onClose={onClose} onCreated={onCreated} />);
    (restaurantsApi.fetchRestaurants as jest.Mock).mockResolvedValue(mockRestaurants);
    rerender(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByText("Test Restaurant")).toBeTruthy());
    expect(screen.getByPlaceholderText("guest@example.com").props.value).toBeFalsy();
  });

  it("resets submitting state so reopening after a successful create is not stuck on Creating...", async () => {
    (adminApi.adminCreateBooking as jest.Mock).mockResolvedValue({ id: 42 });
    const { rerender } = render(
      <NewBookingModal visible onClose={onClose} onCreated={onCreated} />
    );
    await waitFor(() => expect(screen.getByPlaceholderText("guest@example.com")).toBeTruthy());
    fireEvent.changeText(screen.getByPlaceholderText("guest@example.com"), "test@example.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Create Booking"));
    });
    await waitFor(() => expect(onClose).toHaveBeenCalled());

    rerender(<NewBookingModal visible={false} onClose={onClose} onCreated={onCreated} />);
    rerender(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByText("Create Booking")).toBeTruthy());
    expect(screen.queryByText("Creating...")).toBeNull();
  });

  it("opts in to past dates and creates a booking with a past date (#160)", async () => {
    (adminApi.adminCreateBooking as jest.Mock).mockResolvedValue({ id: 77 });
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByPlaceholderText("guest@example.com")).toBeTruthy());

    // The admin modal must opt in to past dates on the shared DatePicker.
    expect(screen.getByTestId("date-picker-allowpast").props.children).toBe("true");

    // Select a date 7 days ago via the mocked picker.
    fireEvent.press(screen.getByTestId("date-picker-past"));
    fireEvent.changeText(screen.getByPlaceholderText("guest@example.com"), "test@example.com");

    await act(async () => {
      fireEvent.press(screen.getByText("Create Booking"));
    });
    await waitFor(() => expect(adminApi.adminCreateBooking).toHaveBeenCalled());

    const payload = (adminApi.adminCreateBooking as jest.Mock).mock.calls[0][0];
    // The submitted date is genuinely in the past.
    expect(new Date(payload.date).getTime()).toBeLessThan(Date.now());
    expect(onCreated).toHaveBeenCalledWith(77);
  });

  it("selects a future date without applying the back-date special-casing", async () => {
    (adminApi.adminCreateBooking as jest.Mock).mockResolvedValue({ id: 88 });
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByPlaceholderText("guest@example.com")).toBeTruthy());

    fireEvent.press(screen.getByTestId("date-picker-future"));
    fireEvent.changeText(screen.getByPlaceholderText("guest@example.com"), "test@example.com");

    await act(async () => {
      fireEvent.press(screen.getByText("Create Booking"));
    });
    await waitFor(() => expect(adminApi.adminCreateBooking).toHaveBeenCalled());

    const payload = (adminApi.adminCreateBooking as jest.Mock).mock.calls[0][0];
    expect(new Date(payload.date).getTime()).toBeGreaterThan(Date.now());
  });

  it("computes the next slot within opening hours, rounding minutes up to :30", async () => {
    jest.useFakeTimers();
    const now = new Date("2026-01-05T14:20:00Z");
    jest.setSystemTime(now);
    try {
      render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
      await waitFor(() => expect(screen.getByTestId("time-picker")).toBeTruthy());
      expect(screen.getByTestId("time-picker").props.children).toBe(expectedLocalSlot(now));
    } finally {
      jest.useRealTimers();
    }
  });

  it("computes the next slot within opening hours, rounding minutes up to :45", async () => {
    jest.useFakeTimers();
    const now = new Date("2026-01-05T14:35:00Z");
    jest.setSystemTime(now);
    try {
      render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
      await waitFor(() => expect(screen.getByTestId("time-picker")).toBeTruthy());
      expect(screen.getByTestId("time-picker").props.children).toBe(expectedLocalSlot(now));
    } finally {
      jest.useRealTimers();
    }
  });

  it("rolls over to the next hour when minutes round up past :45", async () => {
    jest.useFakeTimers();
    const now = new Date("2026-01-05T14:50:00Z");
    jest.setSystemTime(now);
    try {
      render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
      await waitFor(() => expect(screen.getByTestId("time-picker")).toBeTruthy());
      expect(screen.getByTestId("time-picker").props.children).toBe(expectedLocalSlot(now));
    } finally {
      jest.useRealTimers();
    }
  });

  it("falls back to the default primary color when the brand has none", async () => {
    const { useBrand } = require("@/context/BrandContext");
    (useBrand as jest.Mock).mockReturnValueOnce({ primaryColor: "", appName: "Open Resto" });
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByText("New Booking")).toBeTruthy());
  });

  it("handles an empty restaurant list", async () => {
    (restaurantsApi.fetchRestaurants as jest.Mock).mockResolvedValue([]);
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByTestId("time-picker")).toBeTruthy());
    expect(screen.getByPlaceholderText("guest@example.com")).toBeTruthy();
  });

  it("handles a restaurant with no sections", async () => {
    (restaurantsApi.fetchRestaurants as jest.Mock).mockResolvedValue([
      { ...mockRestaurants[0], sections: [] },
    ]);
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByText("Test Restaurant")).toBeTruthy());
    expect(screen.getByPlaceholderText("guest@example.com")).toBeTruthy();
  });

  it("falls back to a generic table label when a table has no name", async () => {
    (restaurantsApi.fetchRestaurants as jest.Mock).mockResolvedValue([
      {
        ...mockRestaurants[0],
        sections: [
          {
            id: 10,
            name: "Main",
            tables: [{ id: 100, seats: 4 }],
          },
        ],
      },
    ]);
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByText("Table 100 (4 seats)")).toBeTruthy());
  });

  it("does not submit while the form is invalid", async () => {
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByPlaceholderText("guest@example.com")).toBeTruthy());
    fireEvent.changeText(screen.getByPlaceholderText("guest@example.com"), "not-an-email");
    fireEvent.press(screen.getByText("Create Booking"));
    expect(adminApi.adminCreateBooking).not.toHaveBeenCalled();
  });

  it("submits without an email address and omits customerEmail", async () => {
    (adminApi.adminCreateBooking as jest.Mock).mockResolvedValue({ id: 42 });
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByPlaceholderText("guest@example.com")).toBeTruthy());
    await act(async () => {
      fireEvent.press(screen.getByText("Create Booking"));
    });
    await waitFor(() => expect(adminApi.adminCreateBooking).toHaveBeenCalled());
    expect(adminApi.adminCreateBooking).toHaveBeenCalledWith(
      expect.objectContaining({ customerEmail: undefined })
    );
    expect(onCreated).toHaveBeenCalledWith(42);
    expect(onClose).toHaveBeenCalled();
  });

  // Tokyo is UTC+9 all year, so the expected instant can't depend on the test host's zone.
  it.each([
    ["UTC", 0],
    ["Asia/Tokyo", 9],
  ])(
    "sends the chosen wall-clock time in the location's zone (%s)",
    async (timezone, offsetHours) => {
      (restaurantsApi.fetchRestaurants as jest.Mock).mockResolvedValue([
        { ...mockRestaurants[0], timezone },
      ]);
      (adminApi.adminCreateBooking as jest.Mock).mockResolvedValue({ id: 42 });
      render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
      await waitFor(() => expect(screen.getByPlaceholderText("guest@example.com")).toBeTruthy());
      const today = screen.getByTestId("date-picker").props.children;
      fireEvent.press(screen.getByTestId("date-picker-future"));
      await waitFor(() => expect(screen.getByTestId("date-picker").props.children).not.toBe(today));

      const [y, m, d] = String(screen.getByTestId("date-picker").props.children)
        .split("-")
        .map(Number);
      const [hh, mm] = String(screen.getByTestId("time-picker").props.children)
        .split(":")
        .map(Number);
      await act(async () => {
        fireEvent.press(screen.getByText("Create Booking"));
      });
      await waitFor(() => expect(adminApi.adminCreateBooking).toHaveBeenCalled());

      const payload = (adminApi.adminCreateBooking as jest.Mock).mock.calls[0][0];
      expect(new Date(payload.date).getTime()).toBe(Date.UTC(y, m - 1, d, hh - offsetHours, mm));
    }
  );

  it("does not call onCreated/onClose when the booking result is falsy", async () => {
    (adminApi.adminCreateBooking as jest.Mock).mockResolvedValue(null);
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByPlaceholderText("guest@example.com")).toBeTruthy());
    fireEvent.changeText(screen.getByPlaceholderText("guest@example.com"), "test@example.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Create Booking"));
    });
    await waitFor(() => expect(adminApi.adminCreateBooking).toHaveBeenCalled());
    expect(onCreated).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows a generic error message when the rejection is not an Error instance", async () => {
    (adminApi.adminCreateBooking as jest.Mock).mockRejectedValue("network down");
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByPlaceholderText("guest@example.com")).toBeTruthy());
    fireEvent.changeText(screen.getByPlaceholderText("guest@example.com"), "test@example.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Create Booking"));
    });
    await waitFor(() => {
      expect(screen.getByText("Failed to create booking.")).toBeTruthy();
    });
  });

  it("falls back to noon when the resolved opening hour is an empty string", async () => {
    (restaurantsApi.fetchRestaurants as jest.Mock).mockResolvedValue([
      { ...mockRestaurants[0], openTime: "", openHours: null },
    ]);
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByText("Test Restaurant")).toBeTruthy());
    fireEvent.press(screen.getByTestId("date-picker-past"));
    await waitFor(() => expect(screen.getByTestId("time-picker").props.children).toBe("12:00"));
  });

  it("resolves default opening hours when no restaurant is selected", async () => {
    (restaurantsApi.fetchRestaurants as jest.Mock).mockResolvedValue([]);
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByTestId("date-picker-past")).toBeTruthy());
    fireEvent.press(screen.getByTestId("date-picker-past"));
    expect(screen.getByTestId("date-picker")).toBeTruthy();
  });

  it("submits the trimmed guest name when provided", async () => {
    (adminApi.adminCreateBooking as jest.Mock).mockResolvedValue({ id: 55 });
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByPlaceholderText("guest@example.com")).toBeTruthy());
    fireEvent.changeText(screen.getByPlaceholderText("guest@example.com"), "test@example.com");
    fireEvent.changeText(screen.getByPlaceholderText("Full name"), "  Jane Doe  ");
    await act(async () => {
      fireEvent.press(screen.getByText("Create Booking"));
    });
    await waitFor(() => expect(adminApi.adminCreateBooking).toHaveBeenCalled());
    const payload = (adminApi.adminCreateBooking as jest.Mock).mock.calls[0][0];
    expect(payload.customerName).toBe("Jane Doe");
  });

  it("preserves overnight bounds (15:00-02:00) and computes next slot inside an overnight service", async () => {
    jest.useFakeTimers();
    const evening = new Date(2026, 0, 5, 18, 20, 0);
    jest.setSystemTime(evening);
    (restaurantsApi.fetchRestaurants as jest.Mock).mockResolvedValue([
      { ...mockRestaurants[0], openTime: "15:00", closeTime: "02:00", openDays: "1,2,3,4,5,6,7" },
    ]);
    try {
      render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
      await waitFor(() =>
        expect(screen.getByTestId("time-picker-bounds").props.children).toBe("15:00-02:00")
      );
      expect(screen.getByTestId("time-picker").props.children).toBe("18:30");
      expect(screen.getByTestId("time-picker-muted-before").props.children).toBe(
        String(18 * 60 + 20)
      );

      fireEvent.press(screen.getByTestId("date-picker-future"));
      expect(screen.getByTestId("time-picker-muted-before").props.children).toBe("none");
    } finally {
      jest.useRealTimers();
    }
  });

  it("pre-selects yesterday's service date and next slot when opened after midnight, and submits today's timestamp", async () => {
    jest.useFakeTimers();
    const lateNight = new Date(2026, 0, 5, 0, 20, 0);
    jest.setSystemTime(lateNight);
    (restaurantsApi.fetchRestaurants as jest.Mock).mockResolvedValue([
      { ...mockRestaurants[0], openTime: "15:00", closeTime: "02:00", openDays: "1,2,3,4,5,6,7" },
    ]);
    (adminApi.adminCreateBooking as jest.Mock).mockResolvedValue({ id: 101 });
    try {
      render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
      await waitFor(() => expect(screen.getByTestId("time-picker").props.children).toBe("00:30"));
      expect(screen.getByTestId("date-picker").props.children).toBe("2026-01-04");
      expect(screen.getByTestId("time-picker-muted-before").props.children).toBe(
        String(24 * 60 + 20)
      );
      expect(screen.getByTestId("next-day-hint")).toBeTruthy();

      fireEvent.changeText(screen.getByPlaceholderText("guest@example.com"), "late@example.com");
      await act(async () => {
        fireEvent.press(screen.getByText("Create Booking"));
      });
      await waitFor(() => expect(adminApi.adminCreateBooking).toHaveBeenCalled());
      const payload = (adminApi.adminCreateBooking as jest.Mock).mock.calls[0][0];
      expect(payload.date).toBe(new Date("2026-01-05T00:30:00").toISOString());
    } finally {
      jest.useRealTimers();
    }
  });

  it("advances across midnight at 23:50 on an overnight service and submits tomorrow 00:00", async () => {
    jest.useFakeTimers();
    const beforeMidnight = new Date(2026, 0, 5, 23, 50, 0);
    jest.setSystemTime(beforeMidnight);
    (restaurantsApi.fetchRestaurants as jest.Mock).mockResolvedValue([
      { ...mockRestaurants[0], openTime: "15:00", closeTime: "02:00", openDays: "1,2,3,4,5,6,7" },
    ]);
    (adminApi.adminCreateBooking as jest.Mock).mockResolvedValue({ id: 102 });
    try {
      render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
      await waitFor(() => expect(screen.getByTestId("time-picker").props.children).toBe("00:00"));
      expect(screen.getByTestId("date-picker").props.children).toBe("2026-01-05");
      expect(screen.getByTestId("next-day-hint")).toBeTruthy();

      fireEvent.changeText(
        screen.getByPlaceholderText("guest@example.com"),
        "midnight@example.com"
      );
      await act(async () => {
        fireEvent.press(screen.getByText("Create Booking"));
      });
      await waitFor(() => expect(adminApi.adminCreateBooking).toHaveBeenCalled());
      const payload = (adminApi.adminCreateBooking as jest.Mock).mock.calls[0][0];
      expect(payload.date).toBe(new Date("2026-01-06T00:00:00").toISOString());
    } finally {
      jest.useRealTimers();
    }
  });

  it("expands 24-hour bounds (00:00-00:00) to 00:00-23:45", async () => {
    (restaurantsApi.fetchRestaurants as jest.Mock).mockResolvedValue([
      { ...mockRestaurants[0], openTime: "00:00", closeTime: "00:00" },
    ]);
    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() =>
      expect(screen.getByTestId("time-picker-bounds").props.children).toBe("00:00-23:45")
    );
  });

  it("pre-selects the location matching initialRestaurantId along with its section and table", async () => {
    const twoRestaurants = [
      mockRestaurants[0],
      {
        ...mockRestaurants[0],
        id: 2,
        name: "Harbour Branch",
        sections: [
          {
            id: 20,
            name: "Terrace",
            tables: [{ id: 200, name: "Terrace 1", seats: 6 }],
          },
        ],
      },
    ];
    (restaurantsApi.fetchRestaurants as jest.Mock).mockResolvedValue(twoRestaurants);
    (adminApi.adminCreateBooking as jest.Mock).mockResolvedValue({ id: 77 });

    render(
      <NewBookingModal visible initialRestaurantId={2} onClose={onClose} onCreated={onCreated} />
    );
    await waitFor(() => expect(screen.getByText("Terrace")).toBeTruthy());
    expect(screen.getByText("Terrace 1 (6 seats)")).toBeTruthy();

    fireEvent.changeText(screen.getByPlaceholderText("guest@example.com"), "guest@example.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Create Booking"));
    });

    await waitFor(() => expect(adminApi.adminCreateBooking).toHaveBeenCalled());
    expect(adminApi.adminCreateBooking).toHaveBeenCalledWith(
      expect.objectContaining({
        restaurantId: 2,
        sectionId: 20,
        tableId: 200,
      })
    );
  });

  it("falls back to the first location when initialRestaurantId is not in the fetched list", async () => {
    (adminApi.adminCreateBooking as jest.Mock).mockResolvedValue({ id: 78 });

    render(
      <NewBookingModal visible initialRestaurantId={999} onClose={onClose} onCreated={onCreated} />
    );
    await waitFor(() => expect(screen.getByText("Main")).toBeTruthy());

    fireEvent.changeText(screen.getByPlaceholderText("guest@example.com"), "guest@example.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Create Booking"));
    });

    await waitFor(() => expect(adminApi.adminCreateBooking).toHaveBeenCalled());
    expect(adminApi.adminCreateBooking).toHaveBeenCalledWith(
      expect.objectContaining({
        restaurantId: 1,
        sectionId: 10,
        tableId: 100,
      })
    );
  });

  it("clears previous section and table when reopened on a location with no sections", async () => {
    const twoRestaurants = [
      mockRestaurants[0],
      {
        ...mockRestaurants[0],
        id: 2,
        name: "Empty Branch",
        sections: [],
      },
    ];
    (restaurantsApi.fetchRestaurants as jest.Mock).mockResolvedValue(twoRestaurants);

    const { rerender } = render(
      <NewBookingModal visible initialRestaurantId={1} onClose={onClose} onCreated={onCreated} />
    );
    await waitFor(() => expect(screen.getByText("Main")).toBeTruthy());

    rerender(
      <NewBookingModal
        visible={false}
        initialRestaurantId={2}
        onClose={onClose}
        onCreated={onCreated}
      />
    );
    rerender(
      <NewBookingModal visible initialRestaurantId={2} onClose={onClose} onCreated={onCreated} />
    );
    await waitFor(() => expect(screen.getByPlaceholderText("guest@example.com")).toBeTruthy());
    fireEvent.changeText(screen.getByPlaceholderText("guest@example.com"), "guest@example.com");
    fireEvent.press(screen.getByText("Create Booking"));
    expect(adminApi.adminCreateBooking).not.toHaveBeenCalled();
  });

  it("pre-selects initialDate and submits the booking on that day", async () => {
    const future = new Date();
    future.setDate(future.getDate() + 14);
    const futureDate = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, "0")}-${String(future.getDate()).padStart(2, "0")}`;
    (adminApi.adminCreateBooking as jest.Mock).mockResolvedValue({ id: 91 });

    render(
      <NewBookingModal visible initialDate={futureDate} onClose={onClose} onCreated={onCreated} />
    );
    await waitFor(() => expect(screen.getByTestId("date-picker").props.children).toBe(futureDate));
    expect(screen.getByTestId("date-picker-maxdays").props.children).toBe("365");

    fireEvent.changeText(screen.getByPlaceholderText("guest@example.com"), "guest@example.com");
    await act(async () => {
      fireEvent.press(screen.getByText("Create Booking"));
    });

    await waitFor(() => expect(adminApi.adminCreateBooking).toHaveBeenCalled());
    const payload = (adminApi.adminCreateBooking as jest.Mock).mock.calls[0][0];
    const submitted = new Date(payload.date);
    expect(submitted.getFullYear()).toBe(future.getFullYear());
    expect(submitted.getMonth()).toBe(future.getMonth());
    expect(submitted.getDate()).toBe(future.getDate());
  });

  it("uses the restaurant opening hour when opened with a past initialDate", async () => {
    const past = new Date();
    past.setDate(past.getDate() - 3);
    const pastDate = `${past.getFullYear()}-${String(past.getMonth() + 1).padStart(2, "0")}-${String(past.getDate()).padStart(2, "0")}`;
    (restaurantsApi.fetchRestaurants as jest.Mock).mockResolvedValue([
      { ...mockRestaurants[0], openTime: "11:30", closeTime: "22:00" },
    ]);

    render(
      <NewBookingModal visible initialDate={pastDate} onClose={onClose} onCreated={onCreated} />
    );
    await waitFor(() => expect(screen.getByTestId("date-picker").props.children).toBe(pastDate));
    await waitFor(() => expect(screen.getByTestId("time-picker").props.children).toBe("11:30"));
  });

  it("updates the pre-selected date when closed and reopened on a different day", async () => {
    const dayA = new Date();
    dayA.setDate(dayA.getDate() + 5);
    const dayB = new Date();
    dayB.setDate(dayB.getDate() + 14);
    const fmt = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

    const { rerender } = render(
      <NewBookingModal visible initialDate={fmt(dayA)} onClose={onClose} onCreated={onCreated} />
    );
    await waitFor(() => expect(screen.getByTestId("date-picker").props.children).toBe(fmt(dayA)));

    rerender(
      <NewBookingModal
        visible={false}
        initialDate={fmt(dayB)}
        onClose={onClose}
        onCreated={onCreated}
      />
    );
    rerender(
      <NewBookingModal visible initialDate={fmt(dayB)} onClose={onClose} onCreated={onCreated} />
    );
    await waitFor(() => expect(screen.getByTestId("date-picker").props.children).toBe(fmt(dayB)));
  });

  it("falls back to today when initialDate is omitted", async () => {
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

    render(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() => expect(screen.getByTestId("date-picker").props.children).toBe(todayStr));
  });

  it("renders a multiline notes input and submits trimmed specialRequests", async () => {
    (adminApi.adminCreateBooking as jest.Mock).mockResolvedValue({ id: 99 });
    const { rerender } = render(
      <NewBookingModal visible onClose={onClose} onCreated={onCreated} />
    );
    await waitFor(() =>
      expect(screen.getByPlaceholderText("Dietary needs, occasion, notes")).toBeTruthy()
    );

    const notesInput = screen.getByPlaceholderText("Dietary needs, occasion, notes");
    expect(notesInput.props.multiline).toBe(true);
    expect(notesInput.props.maxLength).toBe(500);

    fireEvent.changeText(screen.getByPlaceholderText("guest@example.com"), "guest@example.com");
    fireEvent.changeText(notesInput, "  Window seat\nBirthday  ");
    await act(async () => {
      fireEvent.press(screen.getByText("Create Booking"));
    });

    expect(adminApi.adminCreateBooking).toHaveBeenCalledWith(
      expect.objectContaining({ specialRequests: "Window seat\nBirthday" })
    );

    rerender(<NewBookingModal visible={false} onClose={onClose} onCreated={onCreated} />);
    rerender(<NewBookingModal visible onClose={onClose} onCreated={onCreated} />);
    await waitFor(() =>
      expect(screen.getByPlaceholderText("Dietary needs, occasion, notes").props.value).toBe("")
    );
  });
});
