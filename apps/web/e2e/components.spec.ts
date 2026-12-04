import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** Collect CSP violations and page errors. */
function watchForProblems(page: Page) {
  const problems: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" && /Content Security Policy/i.test(msg.text())) {
      problems.push(msg.text());
    }
  });
  page.on("pageerror", (err) => problems.push(err.message));
  return problems;
}

test.describe("Radix components under the strict CSP", () => {
  test("select, dialog, menu and tooltip open with no CSP violations", async ({ page }) => {
    const problems = watchForProblems(page);
    await page.goto("/dev/ui");

    await page.getByRole("combobox", { name: "Ward" }).click();
    await page.getByRole("option", { name: "Demo Ward 4" }).click();
    await expect(page.getByRole("combobox", { name: "Ward" })).toHaveText("Demo Ward 4");

    await page.getByRole("button", { name: "Disable user" }).click();
    const dialog = page.getByRole("dialog", { name: "Disable Demo Volunteer?" });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    await page.getByRole("button", { name: "Review" }).click();
    await expect(page.getByRole("menuitem", { name: "Escalate" })).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "What’s this?" }).hover();
    await expect(page.getByRole("tooltip")).toContainText("logged");

    expect(problems).toEqual([]);
  });

  test("an open dialog traps focus and passes axe", async ({ page }) => {
    await page.goto("/dev/ui");
    await page.getByRole("button", { name: "Disable user" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.locator(":focus")).toHaveCount(1);

    const results = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
