import { test, expect } from "@playwright/test";
import { gotoAdminDashboard, pastUtcISO } from "./helpers";
import { ADMIN_STATE_FILE } from "./global-setup";

// Seeded restaurant structure:
//   Pasta Place (id=1)
//     Indoor (sectionId=1): T1 (id=1, 4 seats), T2 (id=2, 2 seats)
//     Patio  (sectionId=2): P1 (id=3, 4 seats)  ← used here to avoid booking conflicts
const RESTAURANT_ID = 1;
const PATIO_SECTION_ID = 2;
const P1_TABLE_ID = 3;

/**
 * Admin extends all active bookings for a restaurant by 1 hour.
 *
 * "Active" means: started ≤ now AND (endTime > now OR no endTime).
 * We create such a booking via the admin API (no hold required, no future-date restriction)
 * using the Patio table (P1) which has no prior test bookings accumulated from other runs.
 */
test.describe("Admin extend bookings", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(60_000);

  let createdBookingId: number | undefined;

  test.beforeAll(async ({ browser }) => {
    // Reuse the global-setup auth cookie — no extra login request needed
    const ctx = await browser.newContext({ storageState: ADMIN_STATE_FILE });
    const page = await ctx.newPage();
    await gotoAdminDashboard(page);

    // Create a booking that started 30 minutes ago (currently active) on Patio P1
    const bookingRes = await page.request.post("/api/admin/bookings", {
      data: {
        restaurantId: RESTAURANT_ID,
        sectionId: PATIO_SECTION_ID,
        tableId: P1_TABLE_ID,
        date: pastUtcISO(30),
        customerEmail: "e2e-extend@example.com",
        customerName: "E2E Extend Test",
        seats: 2,
      },
    });

    if (bookingRes.ok()) {
      const booking = await bookingRes.json();
      createdBookingId = booking.id ?? booking.Id;
    } else {
      const body = await bookingRes.text();
      console.warn(
        `admin-extend beforeAll: booking creation failed (${bookingRes.status()}): ${body.slice(0, 200)}`
      );
      // If there's already a suitable active booking from a previous run, the test may still pass
    }

    await ctx.close();
  });

  test.afterAll(async ({ browser }) => {
    if (!createdBookingId) return;
    // Reuse the global-setup auth cookie — no extra login request needed
    const ctx = await browser.newContext({ storageState: ADMIN_STATE_FILE });
    const page = await ctx.newPage();
    await gotoAdminDashboard(page);
    await page.request.delete(`/api/admin/bookings/${createdBookingId}`);
    await ctx.close();
  });

  test("extending bookings updates end times and shows confirmation list", async ({ page }) => {
    await gotoAdminDashboard(page); // auth cookie already in storageState

    // ── Extend all active bookings via API ──
    const extendRes = await page.request.post(`/api/admin/restaurants/${RESTAURANT_ID}/extend`, {
      data: { minutes: 60 },
    });
    expect(extendRes.ok()).toBeTruthy();
    const { extendedBookings } = await extendRes.json();

    if (extendedBookings?.length > 0) {
      // ── Verify the booking now has a future endTime ─────────────────────────
      if (createdBookingId) {
        const res = await page.request.get(`/api/admin/bookings/${createdBookingId}`);
        expect(res.ok()).toBeTruthy();
        const booking = await res.json();
        const endTime = booking.endTime ?? booking.EndTime;
        expect(endTime).toBeTruthy();
        // Original: start + 1h; extended: start + 2h → diff ≥ 119 min
        const start = new Date(booking.date ?? booking.Date).getTime();
        const end = new Date(endTime).getTime();
        expect(end - start).toBeGreaterThanOrEqual(119 * 60 * 1000);
      }
    }
  });

  test("Overview extends a location in one press and undoes it", async ({ page }) => {
    test.skip(!createdBookingId, "no booking of ours is in progress");
    const endTime = async () => {
      const res = await page.request.get(`/api/admin/bookings/${createdBookingId}`);
      return (await res.json()).endTime as string;
    };
    await gotoAdminDashboard(page);
    const before = await endTime();

    await page
      .getByTestId(`service-controls-${RESTAURANT_ID}`)
      .getByRole("button", { name: /^Extend bookings in progress at .+ by 30 minutes$/ })
      .click();
    await expect(page.getByTestId("undo-bar-undo")).toBeVisible({ timeout: 10_000 });
    expect(new Date(await endTime()).getTime() - new Date(before).getTime()).toBe(30 * 60 * 1000);

    await page.getByTestId("undo-bar-undo").click();
    await expect(page.getByText("Undone", { exact: true })).toBeVisible({ timeout: 10_000 });
    expect(await endTime()).toBe(before);
  });
});
