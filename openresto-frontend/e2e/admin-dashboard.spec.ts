import { test, expect } from "@playwright/test";
import { gotoAdminDashboard } from "./helpers";

interface OverviewDto {
  todayBookings: number;
  activeHoldsCount: number;
  pausedRestaurantsCount: number;
  todayBookingsList: { seats: number; isCancelled: boolean; status: string }[];
  occupancyData: number[];
}

/**
 * The admin dashboard — the landing screen every admin hits first. No other
 * spec exercises its render path, so a refactor that breaks stats fetching,
 * the metric cards, or the quick-action navigation would slip through.
 *
 *   1. The four metric cards render with values that match /api/admin/overview.
 *   2. The 7-day bookings chart is present, ending on Today.
 *   3. "New Booking" and "View all" navigate to the bookings screen.
 *
 * Runs under chromium-admin (storageState cookie pre-loaded).
 */
test.describe("Admin dashboard", { tag: "@smoke" }, () => {
  test("renders all metric cards with values matching the overview API", async ({ page }) => {
    await gotoAdminDashboard(page);

    // Pull the authoritative numbers from the same endpoint the page uses.
    const res = await page.request.get("/api/admin/overview");
    expect(res.ok()).toBeTruthy();
    const overview = (await res.json()) as OverviewDto;

    // Metric card labels are stable copy in dashboard.tsx.
    // "Today's Bookings" renders on both the metric card and the list header
    // further down — .first() targets the metric card.
    await expect(page.getByText("Today's Bookings", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Active Holds", { exact: true })).toBeVisible();
    await expect(page.getByText("Restaurant Status", { exact: true })).toBeVisible();
    await expect(page.getByText("Guests Today", { exact: true })).toBeVisible();

    // The Today's Bookings and Active Holds card values render as the raw
    // number (see dashboard.tsx metricCards — value: stats.todayCount / .activeHoldsCount).
    await expect(page.locator("text=" + overview.todayBookings).first()).toBeVisible();
    await expect(page.locator("text=" + overview.activeHoldsCount).first()).toBeVisible();

    const guestsToday = overview.todayBookingsList
      .filter((b) => !b.isCancelled && b.status !== "NoShow")
      .reduce((sum, b) => sum + b.seats, 0);
    await expect(
      page.getByText(guestsToday.toLocaleString("en"), { exact: true }).first()
    ).toBeVisible();

    // Restaurant Status reads "Active" when no restaurant is paused, "Paused" otherwise.
    const expectedStatus = overview.pausedRestaurantsCount > 0 ? "Paused" : "Active";
    await expect(page.getByText(expectedStatus, { exact: true })).toBeVisible();
  });

  test("the bookings chart covers the week ending today", async ({ page }) => {
    await gotoAdminDashboard(page);

    await expect(page.getByText("Bookings per Day", { exact: true })).toBeVisible();
    await expect(page.getByText("Last 7 days", { exact: true })).toBeVisible();
    await expect(page.getByText("Today", { exact: true })).toBeVisible();
    await expect(page.getByTestId(/^occupancy-count-\d$/)).toHaveCount(7);
  });

  test("the header and list lead to the bookings screen", async ({ page }) => {
    await gotoAdminDashboard(page);

    await page.getByRole("link", { name: "View all bookings", exact: true }).click();
    await page.waitForURL(/.*\/bookings/, { timeout: 15_000 });

    await page.goto("/admin/dashboard");
    await page.waitForURL(/.*dashboard.*/, { timeout: 15_000 });
    await page.getByRole("button", { name: "New Booking", exact: true }).click();
    await page.waitForURL(/.*\/bookings/, { timeout: 15_000 });
  });
});
