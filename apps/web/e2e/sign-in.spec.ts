import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/**
 * Runs against mocked auth by default (see playwright.config.ts). The mock
 * accepts admin@demo.meridian / demo-password / 123456.
 */
const GOOD = { email: "admin@demo.meridian", password: "demo-password", code: "123456" };

test("the situation room sends signed-out visitors to sign in", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Sign in to the situation room" }),
  ).toBeVisible();
});

test("a wrong code shows one vague error and clears the code", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.locator("form[data-ready]")).toBeVisible();
  await page.getByLabel("Work email").fill(GOOD.email);
  await page.getByLabel("Password").fill(GOOD.password);
  await page.getByLabel("Authenticator code").fill("000000");

  await expect(
    page.getByRole("alert").filter({ hasText: "Email, password or code is wrong" }),
  ).toBeVisible();
  await expect(page.getByLabel("Authenticator code")).toHaveValue("");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("signs in when the sixth digit is typed, then signs out", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.locator("form[data-ready]")).toBeVisible();
  await page.getByLabel("Work email").fill(GOOD.email);
  await page.getByLabel("Password").fill(GOOD.password);
  await page.getByLabel("Authenticator code").fill(GOOD.code);

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByTestId("staff-name")).toHaveText("Demo Admin");
  await expect(
    page.getByText("Admin", { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("empty fields are explained next to each field", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.locator("form[data-ready]")).toBeVisible();
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Enter your work email.")).toBeVisible();
  await expect(page.getByText("Enter your password.")).toBeVisible();
  await expect(page.getByText("Enter all six digits.")).toBeVisible();
});

test("sign-in has no CSP violations or detectable accessibility problems", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" && /Content Security Policy/i.test(msg.text())) {
      problems.push(msg.text());
    }
  });
  page.on("pageerror", (err) => problems.push(err.message));

  await page.goto("/sign-in");
  await expect(page.locator("form[data-ready]")).toBeVisible();
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Enter all six digits.")).toBeVisible();

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  expect(problems).toEqual([]);
});
