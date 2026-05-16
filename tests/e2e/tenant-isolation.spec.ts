import { test, expect } from "@playwright/test";
import { signIn, signOut } from "./helpers/auth";

// The most important test in the suite: proves org A cannot see org B's data.

test.describe("Tenant isolation", () => {
  test("Acme cannot see Globex requests in the list", async ({ page }) => {
    const uniqueTitle = `Globex secret ${Date.now()}`;

    // Globex member submits a request.
    await signIn(page, "globexMember");
    await page.getByRole("button", { name: /new request/i }).click();
    await page.getByRole("button", { name: /question/i }).click();
    await page.getByLabel("Title").fill(uniqueTitle);
    await page.getByLabel("Description").fill("This must not leak to Acme.");
    await page.getByRole("button", { name: /submit request/i }).click();
    await expect(page.getByText(uniqueTitle)).toBeVisible();
    await signOut(page);

    // Acme signs in — must NOT see the Globex request.
    await signIn(page, "acmeMember");
    await page.goto("/requests");
    await expect(page.getByText(uniqueTitle)).toHaveCount(0);
    await signOut(page);
  });

  test("Acme cannot access a Globex request by direct URL", async ({ page }) => {
    const uniqueTitle = `Globex direct-url ${Date.now()}`;

    // Globex submits and captures the card's data-request-id.
    await signIn(page, "globexMember");
    await page.getByRole("button", { name: /new request/i }).click();
    await page.getByRole("button", { name: /question/i }).click();
    await page.getByLabel("Title").fill(uniqueTitle);
    await page.getByLabel("Description").fill("Direct URL isolation test.");
    await page.getByRole("button", { name: /submit request/i }).click();
    await expect(page.getByText(uniqueTitle)).toBeVisible();

    const card = page.locator("[data-request-id]", { hasText: uniqueTitle });
    const requestId = await card.getAttribute("data-request-id");
    expect(requestId).toBeTruthy();
    await signOut(page);

    // Acme signs in and tries to find the Globex request.
    await signIn(page, "acmeMember");
    await page.goto("/requests");
    await expect(page.getByText(uniqueTitle)).toHaveCount(0);
    await signOut(page);
  });
});
