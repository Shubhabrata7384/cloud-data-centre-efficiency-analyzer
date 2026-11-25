import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { attachBrowserGuards, startFastApiServer, type TestServerHandle } from "./helpers";

let server: TestServerHandle;

test.beforeAll(async () => {
  server = await startFastApiServer({ APP_ENV: "development" });
});

test.afterAll(async () => {
  await server.stop();
});

async function runAxeScan(page: import("@playwright/test").Page, label: string) {
  await page.evaluate(async () => {
    await Promise.allSettled(document.getAnimations().map((anim) => anim.finished));
  });
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  const severe = results.violations.filter(
    (v) => v.impact === "critical" || v.impact === "serious"
  );
  expect(severe, `WCAG violations (${label}): ${JSON.stringify(severe, null, 2)}`).toEqual([]);
}

test("WCAG 2.2 AA accessibility across Calculate, Compare, History in Light & Dark themes and responsive viewports", async ({
  browser,
}) => {
  const context = await browser.newContext({ colorScheme: "dark" });
  const page = await context.newPage();
  const guards = await attachBrowserGuards(page);

  await page.goto(server.baseUrl, { waitUntil: "networkidle" });
  // Even with OS dark preference, fresh visit defaults to light mode
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

  await page.getByRole("button", { name: "Calculate Efficiency" }).click();
  await expect(page.getByTestId("result-pue")).toHaveText("1.6000");

  // Calculate Light & Dark scans
  await runAxeScan(page, "Calculate Light Theme");
  await page.getByTestId("theme-toggle-btn").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await runAxeScan(page, "Calculate Dark Theme");

  // Compare Dark & Light scans
  await page.getByRole("tab", { name: "Compare" }).click();
  await page.getByRole("button", { name: "Compare Configurations" }).click();
  await expect(page.getByTestId("winner-badge")).toBeVisible();
  await runAxeScan(page, "Compare Dark Theme");
  await page.getByTestId("theme-toggle-btn").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await runAxeScan(page, "Compare Light Theme");

  // History scan
  await page.getByRole("tab", { name: "History" }).click();
  await expect(page.getByTestId("pagination-summary")).toBeVisible();
  await runAxeScan(page, "History Light Theme");

  // Responsive checks at 1280px, 768px, and 360px (no horizontal page overflow)
  for (const width of [1280, 768, 360]) {
    await page.setViewportSize({ width, height: 800 });
    for (const tabName of ["Calculate", "Compare", "History"] as const) {
      await page.getByRole("tab", { name: tabName }).click();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(overflow, `Horizontal overflow at ${width}px on ${tabName} tab`).toBeLessThanOrEqual(
        2
      );
    }
  }

  await guards.assertClean();
  await context.close();
});
