import { render, screen } from "@testing-library/react-native";
import { OccupancyChart } from "@/components/admin/dashboard/OccupancyChart";
import { getThemeColors } from "@/theme/theme";

const DATES = [
  "2026-12-16",
  "2026-12-17",
  "2026-12-18",
  "2026-12-19",
  "2026-12-20",
  "2026-12-21",
  "2026-12-22",
];

const renderChart = (
  props: Partial<React.ComponentProps<typeof OccupancyChart>> = {},
  isDark = false
) =>
  render(
    <OccupancyChart
      primaryColor="#c2562b"
      colors={getThemeColors(isDark, "warm")}
      isDark={isDark}
      data={[8, 17, 100, 33, 42, 50, 25]}
      dates={DATES}
      counts={[1, 2, 12, 4, 5, 6, 3]}
      {...props}
    />
  );

describe("OccupancyChart", () => {
  it("names each bar by its own weekday and the last one Today", () => {
    renderChart();
    for (const day of ["Wed", "Thu", "Fri", "Sat", "Sun", "Mon", "Today"]) {
      expect(screen.getByText(day)).toBeTruthy();
    }
  });

  it("sums the week and names the busiest day", () => {
    renderChart();
    expect(screen.getByTestId("occupancy-summary").props.children).toBe(
      "33 bookings · 4.7/day · peak Fri"
    );
  });

  it("shows the raw booking count above each bar, not the percentage", () => {
    renderChart({}, true);
    expect(screen.getByTestId("occupancy-count-2").props.children).toBe(12);
    expect(screen.getByTestId("occupancy-count-0").props.children).toBe(1);
  });

  it("says so when the week had no bookings", () => {
    renderChart({ data: Array(7).fill(0), counts: Array(7).fill(0) });
    expect(screen.getByTestId("occupancy-summary").props.children).toBe(
      "No bookings in the last 7 days"
    );
    expect(screen.getByTestId("occupancy-count-6").props.children).toBe(0);
  });

  it("still draws seven bars when the server sent nothing", () => {
    renderChart({ data: [], dates: undefined, counts: undefined });
    expect(screen.getAllByText("–")).toHaveLength(7);
    expect(screen.getByText("Today")).toBeTruthy();
  });
});
