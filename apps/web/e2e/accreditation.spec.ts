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
  await page.getByRole("checkbox", { name: "Demo Ward 3" }).check();
  // The election day defaults to today (Lagos time); the picker is checked by eye.
  await page.getByRole("button", { name: "Issue enrolment code" }).click();

  const card = page.getByTestId("code-card");
  await expect(card.getByRole("img", { name: "Enrolment QR code" })).toBeVisible();
  await expect(card.getByTestId("typed-code")).toHaveText(
    // The mock issues one fixed code whatever the day.
    "K7Q4-MXD2-9ABC ik-demo-ward3-2027-01-16",
  );
  await expect(card).toContainText(/Expires in 1[45]:\d\d/);
  await expect(page.getByTestId("issued-list")).toContainText("Demo Ward 3");

  await page.getByRole("button", { name: "Next observer" }).click();
  await expect(page.getByLabel("Full name")).toHaveValue("");
});

test("an officer runs a group session and approves by number", async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(60_000);
  await context.addCookies([
    { name: "meridian_mock_session", value: "accreditation_officer", url: baseURL ?? "" },
  ]);
  await page.goto("/dashboard/observers");
  await page.getByRole("tab", { name: "Group session" }).click();

  await page.getByRole("combobox", { name: "State" }).click();
  await page.getByRole("option", { name: "Demo State" }).click();
  await page.getByRole("combobox", { name: "LGA" }).click();
  await page.getByRole("option", { name: "Demo LGA" }).click();
  await page.getByRole("combobox", { name: "Ward" }).click();
  await page.getByRole("option", { name: "Demo Ward 3" }).click();
  await page.getByLabel("Most people").fill("0");
  await page.getByRole("button", { name: "Open session" }).click();
  await expect(page.getByText("Enter a number from 1 to 500.")).toBeVisible();
  await page.getByLabel("Most people").fill("40");
  await page.getByRole("button", { name: "Open session" }).click();

  const screen = page.getByTestId("session-screen");
  await expect(screen.getByRole("img", { name: "Group session QR code" })).toBeVisible();
  await expect(screen.getByTestId("session-typed")).toHaveText(
    /^MKS3Q7RD [0-9A-Z]{3}-[0-9A-Z]{3}$/,
  );

  // The mock's phone joins a few seconds in; the queue shows only its number.
  const queue = page.getByTestId("queue");
  await expect(queue).toContainText("4821", { timeout: 15_000 });
  await page.getByRole("button", { name: "Approve 4821" }).click();
  await expect(page.getByText("Nobody waiting.")).toBeVisible();

  await page.getByRole("button", { name: "Close session" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Close session" }).click();
  await expect(page.getByText("This session is closed.", { exact: false })).toBeVisible();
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
