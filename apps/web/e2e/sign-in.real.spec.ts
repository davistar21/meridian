import { expect as baseExpect, test } from "@playwright/test";
import { totpCode } from "../src/server/auth/totp";

/**
 * Real staff sign-in against a migrated, seeded Postgres (pnpm services:up,
 * db:migrate, db:seed). Skipped unless E2E_REAL_AUTH=1. Run it with:
 *   E2E_REAL_AUTH=1 E2E_API_MOCKS=noah pnpm exec playwright test sign-in.real
 * Credentials are the synthetic demo seed from docs/setup.md.
 */
const DEMO = {
  email: "aisha.bello@meridian.test",
  password: "demo-password",
  totpSecret: "JBSWY3DPEHPK3PXP",
};

test.skip(process.env.E2E_REAL_AUTH !== "1", "needs Postgres; set E2E_REAL_AUTH=1");
// One project is enough: the backend rate-limits sign-in attempts per account.
test.skip(({ isMobile }) => isMobile, "runs once, on desktop");
// The first request after a fresh build is cold (DB pool, argon2), so allow more
// than the 5 s default. expect.configure returns a new expect; it changes nothing globally.
const expect = baseExpect.configure({ timeout: 15_000 });

test("a seeded analyst signs in with a real code, sees their role, and signs out", async ({
  page,
  context,
}) => {
  await page.goto("/sign-in");
  await expect(page.locator("form[data-ready]")).toBeVisible();
  await page.getByLabel("Work email").fill(DEMO.email);
  await page.getByLabel("Password").fill(DEMO.password);
  await page.getByLabel("Authenticator code").fill(totpCode(DEMO.totpSecret));

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByTestId("staff-name")).toHaveText("Demo Vetted Analyst");
  await expect(page.getByText("Vetted analyst", { exact: true })).toBeVisible();

  const session = (await context.cookies()).find((c) => c.name === "meridian_session");
  expect(session?.httpOnly).toBe(true);
  expect(session?.sameSite).toBe("Lax");

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("a wrong code is refused by the real backend", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.locator("form[data-ready]")).toBeVisible();
  await page.getByLabel("Work email").fill(DEMO.email);
  await page.getByLabel("Password").fill(DEMO.password);
  await page.getByLabel("Authenticator code").fill("000000");

  await expect(
    page.getByRole("alert").filter({ hasText: "Email, password or code is wrong" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in$/);
});
