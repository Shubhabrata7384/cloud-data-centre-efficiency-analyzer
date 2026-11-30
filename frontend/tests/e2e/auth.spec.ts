import { expect, test } from "@playwright/test";
import { attachBrowserGuards, startFastApiServer, type TestServerHandle } from "./helpers";

const ADMIN_KEY = "e2e-admin-secret-key";
const READONLY_KEY = "e2e-readonly-secret-key";

let prodServer: TestServerHandle;

test.beforeAll(async () => {
  prodServer = await startFastApiServer({
    APP_ENV: "production",
    API_KEYS: ADMIN_KEY,
    READONLY_API_KEYS: READONLY_KEY,
    ALLOWED_HOSTS: "127.0.0.1,localhost",
    HSTS_ENABLED: "false",
  });

  const seed = await fetch(`${prodServer.baseUrl}/api/v1/configurations`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": ADMIN_KEY,
    },
    body: JSON.stringify({
      configuration_name: "Prod Auth Facility",
      unit: "kW",
      it_equipment_power: "500",
      cooling_power: "150",
      total_facility_power: "700",
    }),
  });
  expect(seed.status).toBe(201);
});

test.afterAll(async () => {
  await prodServer.stop();
});

test("D-4 production auth gating, CSP, zero secret persistence, 403 read-only, and delete recovery", async ({
  page,
}) => {
  const guards = await attachBrowserGuards(page);

  await page.goto(prodServer.baseUrl, { waitUntil: "networkidle" });

  // Verify meta tags and no leaked secrets in HTML
  await expect(page.locator('meta[name="history-auth-required"]')).toHaveAttribute(
    "content",
    "true"
  );
  await expect(page.locator('meta[name="docs-enabled"]')).toHaveAttribute("content", "false");
  const html = await page.content();
  expect(html).not.toContain(ADMIN_KEY);
  expect(html).not.toContain(READONLY_KEY);

  // Calculator stays functional without key; global header has no Connect API Key CTA
  await expect(page.getByTestId("header-unlock-btn")).toHaveCount(0);
  await expect(page.getByTestId("auth-status-badge")).toHaveText("History Locked");
  await page.getByRole("button", { name: "Calculate Efficiency" }).click();
  await expect(page.getByTestId("result-pue")).toHaveText("1.6000");

  // Save to History disabled until unlocked with explanation pointing to History
  await expect(page.getByRole("button", { name: "Save to History" })).toBeDisabled();
  await expect(page.getByTestId("results-toolbar")).toContainText(
    "Connect an operator API key in the History tab to save configurations."
  );

  // History shows AuthGateBanner and contextual Connect API Key buttons
  await page.getByRole("tab", { name: "History" }).click();
  await expect(page.getByTestId("auth-gate-banner")).toBeVisible();
  await expect(page.getByTestId("history-header-unlock-btn")).toBeVisible();

  // Connect read-only key -> list succeeds, key never stored in localStorage/sessionStorage
  await page.getByTestId("history-unlock-btn").click();
  await page.getByLabel("Operator API Key", { exact: true }).fill(READONLY_KEY);
  await page.getByTestId("submit-api-key-btn").click();

  await expect(page.getByText("Prod Auth Facility")).toBeVisible();
  const storage = await page.evaluate(() => ({
    local: JSON.stringify(localStorage),
    session: JSON.stringify(sessionStorage),
  }));
  expect(storage.local).not.toContain(READONLY_KEY);
  expect(storage.session).not.toContain(READONLY_KEY);

  // Delete with read-only key -> 403 read-only mode & button recovers
  await page.getByRole("button", { name: "Delete Prod Auth Facility" }).click();
  await page.getByTestId("confirm-delete-btn").click();
  await expect(page.getByTestId("readonly-mode-banner")).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete Prod Auth Facility" })).toBeDisabled();

  // Reload clears volatile in-memory key
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("tab", { name: "History" }).click();
  await expect(page.getByTestId("auth-gate-banner")).toBeVisible();

  // Connect admin key -> simulate 503 failure recovery, then delete succeeds
  await page.getByTestId("history-unlock-btn").click();
  await page.getByLabel("Operator API Key", { exact: true }).fill(ADMIN_KEY);
  await page.getByTestId("submit-api-key-btn").click();
  await expect(page.getByText("Prod Auth Facility")).toBeVisible();

  await page.route("**/api/v1/configurations/*", async (route) => {
    if (route.request().method() === "DELETE") {
      await route.fulfill({
        status: 503,
        headers: {
          "Content-Type": "application/json",
          "X-Request-ID": "e2e-del-recover",
        },
        body: JSON.stringify({
          detail: "Simulated DB failure",
          code: "DATABASE_UNAVAILABLE",
          errors: [],
        }),
      });
    } else {
      await route.continue();
    }
  });

  const delBtn = page.getByRole("button", { name: "Delete Prod Auth Facility" });
  await delBtn.click();
  await page.getByTestId("confirm-delete-btn").click();
  await expect(page.getByTestId("error-request-id")).toHaveText("e2e-del-recover");
  await expect(delBtn).toBeEnabled();
  await expect(delBtn).toHaveText("Delete");

  await page.unroute("**/api/v1/configurations/*");
  await delBtn.click();
  await page.getByTestId("confirm-delete-btn").click();
  await expect(page.getByText("Prod Auth Facility")).toHaveCount(0);

  await guards.assertClean({ allowHttpConsoleErrors: true });
});
