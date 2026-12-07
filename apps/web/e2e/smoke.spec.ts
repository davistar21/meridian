import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const PAGES = [
  { path: "/dev/ui", heading: "Components" },
  { path: "/capture", heading: "Before you start" },
  { path: "/dashboard", heading: "Incidents" },
];

/** Collect CSP violations and page errors while the page loads. */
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

for (const { path, heading } of PAGES) {
  test.describe(path, () => {
    // The situation room is staff-only; act as signed in (mocked auth, see sign-in.spec.ts).
    test.beforeEach(async ({ context, baseURL }) => {
      if (!path.startsWith("/dashboard")) return;
      await context.addCookies([{ name: "meridian_mock_session", value: "1", url: baseURL ?? "" }]);
    });

    test("loads with a CSP and no violations", async ({ page }) => {
      const problems = watchForProblems(page);
      const res = await page.goto(path);
      expect(res?.headers()["content-security-policy"]).toContain("'strict-dynamic'");
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
      expect(problems).toEqual([]);
    });

    test("has no detectable accessibility violations", async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
    });
  });
}

test("the observer app looks like a notes app", async ({ page }) => {
  await page.goto("/capture");
  await expect(page).toHaveTitle("Notes");
});
