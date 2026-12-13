import { expect, test } from "@playwright/test";

/**
 * The accreditation officer's desk on mocks (E2E_API_MOCKS=all). Sealing is
 * real: three throwaway custodian keys are generated in the browser.
 */
test("an officer seals an observer, deploys them, and gets a QR code", async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(90_000);
  await context.addCookies([
    { name: "meridian_mock_session", value: "accreditation_officer", url: baseURL ?? "" },
  ]);
  await page.goto("/dashboard/observers");

  await page.getByRole("button", { name: "Seal and register" }).click();
  await expect(page.getByText("Required.").first()).toBeVisible();

  await page.getByLabel("Full name").fill("Sample Observer");
  await page.getByLabel("Phone number").fill("08000000000");
  await page.getByLabel("Organisation").fill("Demo Observer Group");
  await page.getByRole("button", { name: "Seal and register" }).click();
  await expect(page.getByTestId("registered")).toBeVisible({ timeout: 30_000 });

  await page.getByRole("combobox", { name: "State" }).click();
  await page.getByRole("option", { name: "Demo State" }).click();
  await page.getByRole("combobox", { name: "LGA" }).click();
  await page.getByRole("option", { name: "Demo LGA" }).click();
  await page.getByRole("combobox", { name: "Ward" }).click();
  await page.getByRole("option", { name: "Demo Ward 3" }).click();
  // The election day defaults to today (Lagos time); the picker is checked by eye.
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
  await page.getByRole("button", { name: "Issue enrolment code" }).click();

  const card = page.getByTestId("code-card");
  await expect(card.getByRole("img", { name: "Enrolment QR code" })).toBeVisible();
  await expect(card.getByTestId("typed-code")).toHaveText(`K7Q4-MXD2-9ABC ik-demo-ward3-${day}`);
  await expect(card).toContainText(/Expires in 1[45]:\d\d/);
  await expect(page.getByTestId("issued-list")).toContainText(`Demo Ward 3 · ${day}`);

  await page.getByRole("button", { name: "Register the next observer" }).click();
  await expect(page.getByLabel("Full name")).toHaveValue("");
});

test("other roles can't use the desk", async ({ page, context, baseURL }) => {
  await context.addCookies([
    { name: "meridian_mock_session", value: "vetted_analyst", url: baseURL ?? "" },
  ]);
  await page.goto("/dashboard/observers");
  await expect(
    page.getByText("Only accreditation officers can register and deploy observers."),
  ).toBeVisible();
});
