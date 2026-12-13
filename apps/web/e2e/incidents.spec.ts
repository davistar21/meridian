import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext } from "@playwright/test";

/**
 * The incident queue and review screen against the synthetic v0.4 incidents
 * (E2E_API_MOCKS=all). Mock reviews live in the page's memory, so each test
 * moves between pages by clicking links, never by a fresh page load.
 */

const signInAs = (context: BrowserContext, baseURL: string | undefined, role: string) =>
  context.addCookies([{ name: "meridian_mock_session", value: role, url: baseURL ?? "" }]);

test.describe("as a vetted analyst", () => {
  test.beforeEach(async ({ context, baseURL }) => signInAs(context, baseURL, "vetted_analyst"));

  test("the queue puts duress first and opens an incident", async ({ page }) => {
    await page.goto("/dashboard");
    // Wide screens show a table, phones show cards; check whichever is on screen.
    const rows = page.locator(
      "[data-testid=incident-row]:visible, [data-testid=incident-card]:visible",
    );
    await expect(rows.first()).toBeVisible();
    await expect(rows.first()).toHaveAttribute("data-duress", "true");
    await expect(rows).toHaveCount(4); // the fifth already has a review

    await page.getByRole("link", { name: "Demo PU 019, Market Square" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "BVAS failure at Demo PU 019, Market Square",
    );
    // The hint appears because the classifier disagrees with the observer.
    await expect(page.getByText("The classifier thinks this may be Late opening")).toBeVisible();
    await expect(page.getByText("GPS 3.1 km from the place")).toBeVisible();
  });

  test("an escalation needs a recipient, then leaves the queue", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("link", { name: "Demo PU 012, Town Hall" }).click();

    await page.getByLabel("Yes, it looks real").check();
    await page.getByLabel(/^Yes, keep/).check();
    await page.getByLabel("Escalate").check();
    await page.getByRole("button", { name: "Save review" }).click();
    await expect(page.getByText("Say who it went to.")).toBeVisible();

    await page.getByLabel("Sent to").fill("Situation room lead");
    await page.getByRole("button", { name: "Save review" }).click();
    await expect(page.getByText("Review saved.")).toBeVisible();
    const history = page.getByTestId("review-history");
    await expect(history).toContainText("Escalated");
    await expect(history).toContainText("Sent to Situation room lead");

    await page.getByRole("link", { name: "All incidents" }).click();
    await expect(
      page
        .locator("[data-testid=incident-row]:visible, [data-testid=incident-card]:visible")
        .first(),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Demo PU 012, Town Hall" })).toHaveCount(0);
  });

  test("not credible means dismiss, with a reason", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("link", { name: "Demo ward collation centre" }).click();

    await page.getByLabel("No", { exact: true }).check();
    await expect(page.getByRole("radio", { name: /^Escalate/ })).toBeDisabled();
    await expect(page.getByRole("radio", { name: /^Dismiss/ })).toBeChecked();
    await page.getByRole("button", { name: "Save review" }).click();
    await expect(page.getByText("Give a reason for dismissing.")).toBeVisible();

    await page.getByLabel("Reason for dismissing").fill("Photo of a phone screen");
    await page.getByRole("button", { name: "Save review" }).click();
    await expect(page.getByTestId("review-history")).toContainText("Not credible");
  });

  test("the review screen has no detectable accessibility violations", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("link", { name: "Demo PU 019, Market Square" }).click();
    await expect(page.getByTestId("report-card").first()).toBeVisible();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});

test("an admin can read an incident but not review it", async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL, "admin");
  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Demo PU 012, Town Hall" }).click();
  await expect(
    page.getByText("Only vetted analysts and legal staff can review incidents."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Save review" })).toHaveCount(0);
});
