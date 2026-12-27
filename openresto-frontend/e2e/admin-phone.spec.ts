import { test, expect, type Page } from "@playwright/test";
import { futureDateStr } from "./helpers";
import { ADMIN_STATE_FILE } from "./global-setup";

const PASTA_PLACE_ID = 1;
const PATIO_SECTION_ID = 2;
const P1_TABLE_ID = 3;

const PHONE = { width: 390, height: 844 };
const PHONE_LANDSCAPE = { width: 844, height: 390 };

/** On the page rather than reachable by scrolling sideways, which only a layout engine can tell. */
async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

/**
 * The admin below 600px: a tab bar for the sidebar, and a day list for the timetable.
 *
 * Runs under the admin projects (storageState cookie pre-loaded).
 */
test.describe("Admin on a phone", () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test("the tab bar reaches every working screen", async ({ page }) => {
    await page.goto("/admin/dashboard");
    const bar = page.getByTestId("admin-tab-bar");
    await expect(bar).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId("sidebar-identity")).toHaveCount(0);

    for (const [tab, path] of [
      ["bookings", "/admin/bookings"],
      ["tonight", "/admin/tonight"],
      ["waitlist", "/admin/waitlist"],
      ["more", "/admin/more"],
      ["overview", "/admin/dashboard"],
    ]) {
      await page.getByTestId(`admin-tab-${tab}`).tap();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(bar.locator('[aria-current="page"]')).toHaveAttribute(
        "data-testid",
        `admin-tab-${tab}`
      );
      await expect(bar).toBeInViewport({ ratio: 1 });
      await expectNoSidewaysScroll(page);
    }
  });

  test("More opens notifications, and a wider window goes back to the sidebar", async ({
    page,
  }) => {
    await page.goto("/admin/more");
    await page.getByTestId("more-notifications").tap();
    await expect(page).toHaveURL(/\/admin\/notifications$/);
    await expect(page.getByText("Mark all read", { exact: true })).toBeInViewport({ ratio: 1 });
    await expectNoSidewaysScroll(page);

    await page.goto("/admin/more");
    await expect(page.getByTestId("more-log-out")).toBeVisible();
    await page.setViewportSize(PHONE_LANDSCAPE);
    await expect(page).toHaveURL(/\/admin\/dashboard$/);
    await expect(page.getByTestId("sidebar-identity")).toBeAttached();
  });

  test("a setup page opens from its link", async ({ page }) => {
    await page.goto("/admin/settings/account");
    await expect(page.getByText("Account Security", { exact: true })).toBeVisible();
    await expect(page.getByTestId("admin-tab-bar")).toBeVisible();
    await expectNoSidewaysScroll(page);
  });

  test("rotating keeps what was typed", async ({ page }) => {
    await page.goto("/admin/waitlist");
    const name = page.getByTestId("waitlist-add-name");
    await name.fill("Half typed");

    await page.setViewportSize(PHONE_LANDSCAPE);
    await expect(page.getByTestId("admin-tab-bar")).toHaveCount(0);
    await expect(name).toHaveValue("Half typed");

    await page.setViewportSize(PHONE);
    await expect(page.getByTestId("admin-tab-bar")).toBeVisible();
    await expect(name).toHaveValue("Half typed");
  });

  test.describe("with a booking", () => {
    const day = futureDateStr(20);
    let bookingId: number;

    test.beforeAll(async ({ browser }) => {
      const ctx = await browser.newContext({ storageState: ADMIN_STATE_FILE });
      const res = await ctx.request.post("/api/admin/bookings", {
        data: {
          restaurantId: PASTA_PLACE_ID,
          sectionId: PATIO_SECTION_ID,
          tableId: P1_TABLE_ID,
          date: `${day}T16:00:00Z`,
          customerEmail: "e2e-phone@example.com",
          customerName: "E2E Phone Guest",
          seats: 2,
        },
      });
      expect(res.ok()).toBeTruthy();
      bookingId = ((await res.json()) as { id: number }).id;
      await ctx.close();
    });

    test.afterAll(async ({ browser }) => {
      if (!bookingId) return;
      const ctx = await browser.newContext({ storageState: ADMIN_STATE_FILE });
      await ctx.request.delete(`/api/admin/bookings/${bookingId}`);
      await ctx.close();
    });

    test("Bookings lists one day, and a row opens the booking", async ({ page }) => {
      await page.goto(`/admin/bookings?restaurantId=${PASTA_PLACE_ID}&date=${day}`);
      const row = page.getByTestId(`booking-row-${bookingId}`);
      await expect(row).toBeVisible();
      await expect(page.getByTestId("bookings-toolbar")).toHaveCount(0);

      await page.getByTestId("grid-nav-next").tap();
      await expect(row).toHaveCount(0);
      await page.getByTestId("grid-nav-prev").tap();
      await row.tap();

      const dialog = page.getByRole("dialog", { name: "Booking details" });
      await expect(dialog.getByText("E2E Phone Guest", { exact: true })).toBeVisible();
      await expectNoSidewaysScroll(page);
    });
  });
});
