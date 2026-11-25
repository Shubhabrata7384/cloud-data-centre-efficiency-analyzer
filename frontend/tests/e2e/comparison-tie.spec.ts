import { expect, test } from "@playwright/test";
import { attachBrowserGuards, startFastApiServer, type TestServerHandle } from "./helpers";

let server: TestServerHandle;

test.beforeAll(async () => {
  server = await startFastApiServer({ APP_ENV: "development" });
});

test.afterAll(async () => {
  await server.stop();
});

test("comparison workflow renders winner deltas and explicit tie summary without A-vs-A labels", async ({
  page,
}) => {
  const guards = await attachBrowserGuards(page);
  await page.goto(server.baseUrl, { waitUntil: "networkidle" });

  await page.getByRole("tab", { name: "Compare" }).click();

  // Winner comparison
  await page.getByRole("button", { name: "Compare Configurations" }).click();
  await expect(page.getByTestId("winner-badge")).toContainText(
    "Configuration B: Optimized Cooling"
  );
  await expect(page.getByTestId("delta-chips")).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(2);

  // Equal configurations -> explicit Tie handling
  await page.locator("#compare-B-it").fill("500");
  await page.locator("#compare-B-cooling").fill("250");
  await page.locator("#compare-B-total").fill("900");

  await page.getByRole("button", { name: "Compare Configurations" }).click();
  await expect(page.getByTestId("tie-badge")).toHaveText("Identical Efficiency (Tie)");
  await expect(page.getByTestId("tie-delta-summary")).toContainText("1.8000");
  await expect(page.getByTestId("winner-badge")).toHaveCount(0);

  const pageText = await page.locator("main").innerText();
  expect(pageText).not.toContain(
    "Configuration A: Traditional Facility vs Configuration A: Traditional Facility"
  );

  await guards.assertClean();
});
