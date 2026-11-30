import { expect, test } from "@playwright/test";
import { attachBrowserGuards, startFastApiServer, type TestServerHandle } from "./helpers";

let server: TestServerHandle;

test.beforeAll(async () => {
  server = await startFastApiServer({ APP_ENV: "development" });
});

test.afterAll(async () => {
  await server.stop();
});

test("dashboard smoke, light-mode default, tier ladder, ResultsToolbar, Chart.js lazy donut, theme toggle, and 429/503 handling", async ({
  page,
}) => {
  const guards = await attachBrowserGuards(page);

  await page.goto(server.baseUrl, { waitUntil: "networkidle" });

  // 1. Health badge reaches Operational and fresh visit defaults to light theme
  await expect(page.getByTestId("health-badge")).toContainText("Operational · SQLite Ready");
  const initialTheme = await page.locator("html").getAttribute("data-theme");
  expect(initialTheme).toBe("light");
  const storedBeforeToggle = await page.evaluate(() => localStorage.getItem("dca-theme"));
  expect(storedBeforeToggle).toBeNull();

  // Explicit toggle persists dark theme across reload, then restore light theme
  await page.getByTestId("theme-toggle-btn").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByTestId("theme-toggle-btn").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

  // 2. Calculator starts cleanly with empty results state, IT Equipment Power is editable, then computes Reference Example
  await expect(page.getByTestId("results-empty-state")).toBeVisible();
  const itPowerInput = page.getByLabel(/IT Equipment Power/i);
  await expect(itPowerInput).toBeEnabled();
  await expect(itPowerInput).toHaveValue("500");
  await itPowerInput.fill("450");
  await expect(page.getByLabel(/Other Facility Power/i)).toHaveValue("150 kW");
  await expect(page.getByLabel(/Other Facility Power/i)).toHaveAttribute("readonly", "");
  await page.getByRole("button", { name: "Reference Example", exact: true }).click();
  await expect(itPowerInput).toHaveValue("500");
  await expect(page.getByLabel(/Other Facility Power/i)).toHaveValue("100 kW");

  await expect(page.getByTestId("result-pue")).toHaveText("1.6000");
  await expect(page.getByTestId("result-pue-ideal")).toHaveText("Ideal: 1.0000");
  await expect(page.getByTestId("result-pue-delta")).toHaveText("+0.6000 above ideal");
  await expect(page.getByTestId("result-dcie")).toHaveText("62.50%");
  await expect(page.getByTestId("result-total-power")).toHaveText("800 kW");
  await expect(page.getByTestId("result-it-power")).toHaveText("500 kW");
  await expect(page.getByTestId("result-cooling-power")).toHaveText("200 kW");
  await expect(page.getByTestId("result-other-power")).toHaveText("100 kW");
  await expect(page.getByTestId("share-donut-section")).toContainText("100.00%");
  await expect(page.getByTestId("pue-tier-ladder")).toBeVisible();
  await expect(page.getByTestId("tier-ladder-moderate")).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("img", { name: /Power share breakdown donut chart/i })).toBeVisible();

  // Save to History via ResultsToolbar, verify in History, then delete entry
  await page.getByRole("button", { name: "Save to History" }).click();
  await expect(page.getByTestId("toast-item")).toContainText("Configuration saved");
  await page.getByRole("tab", { name: "History" }).click();
  await expect(page.getByText("Reference Data Centre")).toBeVisible();
  await page.getByRole("button", { name: "Delete Reference Data Centre" }).click();
  await page.getByTestId("confirm-delete-btn").click();
  await expect(page.getByTestId("history-empty-state")).toBeVisible();

  // Return to Calculate & verify Send to Compare from ResultsToolbar
  await page.getByRole("tab", { name: "Calculate" }).click();
  await page.getByRole("button", { name: "Send to Compare" }).click();
  await expect(page.locator("#compare-A-name")).toHaveValue("Reference Data Centre");
  await page.getByRole("tab", { name: "Calculate" }).click();

  // 3. Partial IT subsystem breakdown omits blank subsystems
  await page.getByLabel(/Storage \(kW\)/i).fill("");
  await page.getByLabel(/Networking \(kW\)/i).fill("");
  await page.getByLabel(/Servers \(kW\)/i).fill("400");
  await page.getByLabel(/Cooling Power/i).fill("160");
  await page.getByLabel(/Total Facility Power/i).fill("640");

  const [partialReq] = await Promise.all([
    page.waitForRequest(
      (req) => req.url().includes("/api/v1/calculate") && req.method() === "POST"
    ),
    page.getByRole("button", { name: "Calculate Efficiency" }).click(),
  ]);
  const sentJson = partialReq.postDataJSON() as Record<string, unknown>;
  expect(sentJson.servers_power).toBe("400");
  expect("storage_power" in sentJson).toBe(false);
  expect("networking_power" in sentJson).toBe(false);
  await expect(page.getByTestId("result-pue")).toHaveText("1.6000");

  // 4. HTTP 429 rate-limit notification and countdown
  await page.route("**/api/v1/calculate", async (route) => {
    await route.fulfill({
      status: 429,
      headers: {
        "Content-Type": "application/json",
        "Retry-After": "18",
        "X-Request-ID": "e2e-429-req",
      },
      body: JSON.stringify({
        detail: "Rate limit exceeded. Retry available in 18s.",
        code: "RATE_LIMIT_EXCEEDED",
        errors: [],
      }),
    });
  });

  await page.getByRole("button", { name: "Calculate Efficiency" }).click();
  await expect(page.getByTestId("rate-limit-countdown")).toContainText("18s remaining");
  await expect(page.getByTestId("error-request-id")).toHaveText("e2e-429-req");
  await page.unroute("**/api/v1/calculate");

  // 5. HTTP 503 readiness banner with Retry probe
  await page.route("**/health/ready", async (route) => {
    await route.fulfill({
      status: 503,
      headers: {
        "Content-Type": "application/json",
        "X-Request-ID": "e2e-503-probe",
      },
      body: JSON.stringify({
        status: "degraded",
        service: "analyzer",
        environment: "development",
        database: "error",
        database_ok: false,
        history_auth_required: false,
        detail: "Database readiness check failed.",
        code: "DATABASE_UNAVAILABLE",
        errors: [],
      }),
    });
  });

  await page.getByRole("tab", { name: "History" }).click();
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.getByTestId("service-health-banner")).toBeVisible();
  await expect(page.getByTestId("health-request-id")).toHaveText("e2e-503-probe");

  await page.unroute("**/health/ready");
  await page.getByTestId("health-retry-btn").click();
  await expect(page.getByTestId("health-badge")).toContainText("Operational · SQLite Ready");

  await guards.assertClean({ allowHttpConsoleErrors: true });
});
