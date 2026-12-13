import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/** PRD demo step 6: legal builds a pack and signs the draft certificate (mocked). */

test.beforeEach(({ context, baseURL }) =>
  context.addCookies([{ name: "meridian_mock_session", value: "legal", url: baseURL ?? "" }]),
);

test("legal builds an evidence pack and signs the certificate", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Demo PU 012, Town Hall" }).click();

  await page.getByRole("button", { name: "Build evidence pack" }).click();
  await expect(page.getByText(/Building the pack/)).toBeVisible();
  await expect(page.getByLabel("Your full name")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Pack fingerprint (SHA-256)")).toBeVisible();

  await page.getByRole("button", { name: "Sign certificate" }).click();
  await expect(page.getByText("Tick the box to attest.")).toBeVisible();

  await page.getByLabel("Your full name").fill("Demo Legal Officer");
  await page.getByLabel("Your position").fill("Head of legal");
  await page.getByLabel(/I have read the certificate/).check();
  const axe = await new AxeBuilder({ page }).include("[data-testid=evidence-panel]").analyze();
  expect(axe.violations).toEqual([]);

  await page.getByRole("button", { name: "Sign certificate" }).click();
  await expect(page.getByTestId("certificate-signed")).toContainText("Demo Legal Officer");
});

test("an analyst doesn't see the evidence panel", async ({ page, context, baseURL }) => {
  await context.clearCookies();
  await context.addCookies([
    { name: "meridian_mock_session", value: "vetted_analyst", url: baseURL ?? "" },
  ]);
  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Demo PU 012, Town Hall" }).click();
  await expect(page.getByRole("heading", { name: "Review", exact: true })).toBeVisible();
  await expect(page.getByTestId("evidence-panel")).toHaveCount(0);
});
