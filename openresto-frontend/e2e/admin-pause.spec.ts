import { test, expect } from "@playwright/test";
import {
  gotoAdminDashboard,
  futureDateStr,
  expectVisibleWithReload,
  selectBookingDate,
} from "./helpers";

const PASTA_PLACE_ID = 1;

/**
 * Admin pauses bookings for a restaurant.
 *
 * A pause closes the sittings inside its window, not the whole book: a slot the window
 * covers offers no times, a slot beyond it stays bookable, and unpausing restores both.
 *
 * The guest-facing specs pause and unpause via direct API calls (authenticated via
 * storageState); the last one drives the Overview's own buttons.
 */
test.describe("Admin pause bookings", () => {
  test.describe.configure({ mode: "serial" });

  test.afterEach(async ({ page }) => {
    // Always unpause to leave the DB in a clean state
    await page.request.post(`/api/admin/restaurants/${PASTA_PLACE_ID}/unpause`, { data: {} });
  });

  test("pausing a restaurant hides all time slots on the booking form", async ({ page }) => {
    await gotoAdminDashboard(page);

    // ── Pause via API (authenticated via storageState cookie) ─────────────────
    // Three days, so the window covers every one of tomorrow's slots whatever time
    // of day the suite runs.
    const pauseRes = await page.request.post(`/api/admin/restaurants/${PASTA_PLACE_ID}/pause`, {
      data: { minutes: 3 * 24 * 60 },
    });
    expect(pauseRes.ok()).toBeTruthy();

    // ── Customer navigates to the locations list ───────────────────────────────
    await page.goto(`/book?restaurantId=${PASTA_PLACE_ID}`);
    // The list hydrates from a rate-limited fetch; reload (cool-down first) if
    // it hasn't rendered within the window — see expectVisibleWithReload.
    await expectVisibleWithReload(page, page.getByTestId("locations-filter-bar"), {
      timeout: 20_000,
    });

    // Pick tomorrow via the calendar picker so we're not looking at today's
    // half-gone slot list for an unrelated reason
    await selectBookingDate(page, futureDateStr(1));

    // When paused, every slot has isAvailable:false → the card offers no times at
    // all, so there is no way into the booking drawer. Scope to the paused card:
    // `/book?restaurantId=` deep-links into the full locations list, so an
    // unscoped slot count also picks up every other location's times.
    const pausedCard = page.getByTestId(`location-item-${PASTA_PLACE_ID}`);
    await expect(
      pausedCard.getByText("No times available, try another date or party size")
    ).toBeVisible({ timeout: 20_000 });
    await expect(pausedCard.getByLabel(/^Book .+ at \d{2}:\d{2}$/)).toHaveCount(0);
  });

  test("a pause leaves dates beyond its window bookable", async ({ page }) => {
    await gotoAdminDashboard(page);

    const pauseRes = await page.request.post(`/api/admin/restaurants/${PASTA_PLACE_ID}/pause`, {
      data: { minutes: 60 },
    });
    expect(pauseRes.ok()).toBeTruthy();

    // A one-hour pause is about tonight's service. Next week is untouched.
    const nextWeek = futureDateStr(7);
    const res = await page.request.get(
      `/api/restaurants/${PASTA_PLACE_ID}/availability?date=${nextWeek}&seats=2`
    );
    expect(res.ok()).toBeTruthy();
    const { slots } = await res.json();
    expect((slots as { isAvailable: boolean }[]).some((s) => s.isAvailable)).toBeTruthy();
  });

  test("unpausing a restaurant restores available slots", async ({ page }) => {
    await gotoAdminDashboard(page);

    // Pause, then immediately unpause
    await page.request.post(`/api/admin/restaurants/${PASTA_PLACE_ID}/pause`, {
      data: { minutes: 60 },
    });
    await page.request.post(`/api/admin/restaurants/${PASTA_PLACE_ID}/unpause`, { data: {} });

    // Verify availability via the API — at least one slot must be available
    const tomorrow = futureDateStr(1);
    const res = await page.request.get(
      `/api/restaurants/${PASTA_PLACE_ID}/availability?date=${tomorrow}&seats=2`
    );
    expect(res.ok()).toBeTruthy();
    const { slots } = await res.json();
    const hasAvailable = (slots as { isAvailable: boolean }[]).some((s) => s.isAvailable);
    expect(hasAvailable).toBeTruthy();
  });

  test("Overview pauses a location in one press and undoes it", async ({ page }) => {
    await gotoAdminDashboard(page);
    const controls = page.getByTestId(`service-controls-${PASTA_PLACE_ID}`);

    await controls.getByRole("button", { name: /^Pause bookings at .+ for 1 hour$/ }).click();
    await expect(controls.getByText(/^Paused until /)).toBeVisible({ timeout: 10_000 });

    await page.getByTestId("undo-bar-undo").click();
    await expect(controls.getByText("Pause new bookings", { exact: true })).toBeVisible({
      timeout: 10_000,
    });
  });
});
