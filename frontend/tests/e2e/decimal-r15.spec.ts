import { expect, test } from "@playwright/test";
import { attachBrowserGuards, startFastApiServer, type TestServerHandle } from "./helpers";

let server: TestServerHandle;

test.beforeAll(async () => {
  server = await startFastApiServer({ APP_ENV: "development" });
});

test.afterAll(async () => {
  await server.stop();
});

test("R-15 (0.1 + 0.2 = 0.3 MW) and large+small Decimal power aggregation (900 GW + 0.12 mW)", async ({
  page,
}) => {
  const guards = await attachBrowserGuards(page);
  await page.goto(server.baseUrl, { waitUntil: "networkidle" });

  // R-15: 0.1 + 0.2 = 0.3 MW must pass client Decimal validation and compute PUE 3.0000
  await page.getByLabel("Power Unit").selectOption("MW");
  await page.getByLabel(/Servers/i).fill("");
  await page.getByLabel(/Storage/i).fill("");
  await page.getByLabel(/Networking/i).fill("");
  await page.getByLabel(/IT Equipment Power/i).fill("0.1");
  await page.getByLabel(/Cooling Power/i).fill("0.2");
  await page.getByLabel(/Total Facility Power/i).fill("0.3");

  const [r15Res] = await Promise.all([
    page.waitForResponse(
      (res) => res.url().includes("/api/v1/calculate") && res.request().method() === "POST"
    ),
    page.getByRole("button", { name: "Calculate Efficiency" }).click(),
  ]);
  expect(r15Res.status()).toBe(200);
  await expect(page.getByTestId("result-pue")).toHaveText("3.0000");
  await expect(page.getByTestId("result-dcie")).toHaveText("33.33%");
  await expect(page.getByTestId("result-other-power")).toHaveText("0 MW");

  // Large and small power aggregation within 1 TW ceiling (900,000,000,000 W + 0.00006 W + 0.00006 W)
  await page.getByLabel("Power Unit").selectOption("W");
  await page.getByLabel(/Servers/i).fill("900000000000");
  await page.getByLabel(/Storage/i).fill("0.00006");
  await page.getByLabel(/Networking/i).fill("0.00006");
  await page.getByLabel(/Cooling Power/i).fill("10000000000");
  await page.getByLabel(/Total Facility Power/i).fill("950000000000");

  await expect(page.getByTestId("it-breakdown-sum")).toContainText("900000000000.00012 W");

  const [aggReq] = await Promise.all([
    page.waitForRequest(
      (req) => req.url().includes("/api/v1/calculate") && req.method() === "POST"
    ),
    page.getByRole("button", { name: "Calculate Efficiency" }).click(),
  ]);
  const sent = aggReq.postDataJSON() as Record<string, unknown>;
  expect(sent.servers_power).toBe("900000000000");
  expect(sent.storage_power).toBe("0.00006");
  expect(sent.networking_power).toBe("0.00006");

  await expect(page.getByTestId("result-pue")).toHaveText("1.0556");

  await guards.assertClean();
});
