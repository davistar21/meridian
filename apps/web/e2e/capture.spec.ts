import { expect, test, type Page } from "@playwright/test";

/**
 * The observer app end to end, with Chromium's fake camera and a fixed GPS
 * fix near Demo PU 012. Runs on mocks (E2E_API_MOCKS=all), but the crypto is
 * real: PBKDF2 PINs, blind-RSA enrolment, ECDSA-signed manifests.
 */
test.use({
  launchOptions: {
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  },
  permissions: ["camera", "microphone", "geolocation"],
  geolocation: { latitude: 6.5031, longitude: 3.3541 },
});
test.skip(({ browserName }) => browserName !== "chromium", "fake camera is Chromium-only");

const PIN = "2468";
const SAFETY_PIN = "1357";
const TICKET = "K7Q4-MXD2-9ABC ik-demo-ward3-2027-01-16";

async function setUpPins(page: Page) {
  await page.goto("/capture");
  await page.getByRole("button", { name: "Set up PINs" }).click();
  await page.getByLabel("PIN", { exact: true }).fill(PIN);
  await page.getByLabel("Type the PIN again").fill(PIN);
  await page.getByLabel("Safety PIN").fill(SAFETY_PIN);
  await page.getByRole("button", { name: "Save PINs" }).click();

  await expect(page.getByRole("heading", { name: "Join your ward" })).toBeVisible({
    timeout: 30_000,
  });
}

async function setUpAndEnrol(page: Page) {
  await setUpPins(page);
  await page.getByLabel("Or type what's under the code").fill(TICKET);
  await page.getByRole("button", { name: "Join", exact: true }).click();
  await expect(page.getByRole("button", { name: "Record video" })).toBeVisible({
    timeout: 30_000,
  });
}

test("an observer joins a group session and is enrolled once approved", async ({ page }) => {
  test.setTimeout(120_000);
  await setUpPins(page);
  // What the officer's screen shows under the QR code: handle, then this minute's code.
  await page.getByLabel("Or type what's under the code").fill("MKS3Q7RD 7KD-Q2M");
  await page.getByRole("button", { name: "Join", exact: true }).click();

  // On mocks, joining makes three throwaway 3072-bit custodian keys in the browser: slow.
  await expect(page.getByRole("heading", { name: "Your details" })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole("button", { name: "Send to the officer" }).click();
  await expect(page.getByText("Fill this in.").first()).toBeVisible();
  await page.getByLabel("Full name").fill("Sample Observer");
  await page.getByLabel("Phone number").fill("08000000000");
  await page.getByLabel("Organisation").fill("Sample Group");
  await page.getByRole("button", { name: "Send to the officer" }).click();

  await expect(page.getByTestId("match-code")).toHaveText("4821", { timeout: 30_000 });
  // The mock approves after two polls; the phone then redeems its code blind.
  await expect(page.getByRole("button", { name: "Record video" })).toBeVisible({
    timeout: 30_000,
  });
});

test("an observer enrols, takes a photo, and it sends", async ({ page }) => {
  test.setTimeout(120_000);
  await setUpAndEnrol(page);
  await expect(page.getByTestId("outbox-summary")).toHaveText("No reports yet.");

  await page.getByRole("button", { name: "Take photo" }).click();
  await page.getByRole("button", { name: "Capture" }).click();

  await expect(page.getByRole("heading", { name: "What happened?" })).toBeVisible();
  // The nearest place to the GPS fix is chosen for the observer.
  await expect(page.getByRole("radio", { name: /Demo PU 012, Town Hall/ })).toBeChecked();
  await page.getByRole("button", { name: "Seal and send" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Choose what you saw." })).toBeVisible();
  await page.getByRole("radio", { name: "Vote buying" }).check();
  await page.getByRole("button", { name: "Seal and send" }).click();

  await expect(page.getByText("Sealed. It will send by itself.")).toBeVisible();
  await expect(page.getByTestId("outbox-item").first()).toHaveAttribute("data-status", "sent", {
    timeout: 15_000,
  });
  await expect(page.getByTestId("outbox-summary")).toHaveText("Everything has been sent.");
});

test("a video is sealed chunk by chunk, and Other needs a note", async ({ page }) => {
  test.setTimeout(120_000);
  await setUpAndEnrol(page);

  await page.getByRole("button", { name: "Record video" }).click();
  await expect(page.getByTestId("sealed-count")).toContainText("2 sealed", { timeout: 15_000 });
  await page.getByRole("button", { name: "Stop" }).click();

  await page.getByRole("radio", { name: "Other" }).check();
  await page.getByRole("button", { name: "Seal and send" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Add a short note." })).toBeVisible();
  await page.getByLabel("Note").fill("Crowd blocking the entrance");
  await page.getByRole("button", { name: "Seal and send" }).click();

  await expect(page.getByTestId("outbox-item").first()).toHaveAttribute("data-status", "sent", {
    timeout: 15_000,
  });
});

test("the safety PIN opens a calculator; a wrong PIN opens nothing", async ({ page }) => {
  test.setTimeout(120_000);
  await setUpAndEnrol(page);
  await page.getByRole("button", { name: "Lock" }).click();

  await page.getByLabel("Enter PIN").fill("0000");
  await page.getByRole("button", { name: "Open" }).click();
  await expect(page.getByText("Wrong PIN.")).toBeVisible({ timeout: 15_000 });

  await page.getByLabel("Enter PIN").fill(SAFETY_PIN);
  await page.getByRole("button", { name: "Open" }).click();
  const calc = page.getByRole("region", { name: "Calculator" });
  await expect(calc).toBeVisible({ timeout: 15_000 });
  for (const k of ["7", "×", "6", "="])
    await calc.getByRole("button", { name: k, exact: true }).click();
  await expect(calc.locator("output")).toHaveText("42");
  await expect(page.getByRole("button", { name: "Record video" })).toHaveCount(0);
});
