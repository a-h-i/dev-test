import { test, expect } from "@playwright/test";
import { signIn } from "./helpers/auth";

test("submit a request — card appears in the list with PENDING badge", async ({ page }) => {
  await signIn(page, "acmeMember");
  const title = `E2E request ${Date.now()}`;

  // Open the New Request sheet.
  await page.getByRole("button", { name: /new request/i }).click();
  // Step 1: pick category.
  await page.getByRole("button", { name: /bug report/i }).click();
  // Step 2: fill details.
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Description").fill(
    "Repro steps: navigate to billing page, see 500 error.",
  );
  await page.getByRole("button", { name: /submit request/i }).click();

  // Sheet closes, success toast appears, card is in the list.
  await expect(page.getByText("Request submitted successfully")).toBeVisible();
  await expect(page.getByText(title)).toBeVisible();

  // The new card should show the "New" (PENDING) status badge.
  const card = page.locator("[data-request-id]", { hasText: title });
  await expect(card.getByText("New")).toBeVisible();
});

test("validation prevents submitting with empty fields", async ({ page }) => {
  await signIn(page, "acmeMember");

  await page.getByRole("button", { name: /new request/i }).click();
  await page.getByRole("button", { name: /question/i }).click();
  // Try to submit without filling anything.
  await page.getByRole("button", { name: /submit request/i }).click();
  // At least one field-level validation error should appear.
  await expect(page.getByText(/must be at least/i).first()).toBeVisible();
});
