import { test, expect } from "@playwright/test";
import { signIn, signOut } from "./helpers/auth";

test.describe("Admin dashboard", () => {
  test("super-admin sees requests from both orgs", async ({ page }) => {
    await signIn(page, "superAdmin");
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: /admin/i })).toBeVisible();

    // At least one row must exist (relies on seeded data or earlier test runs).
    const rows = page.getByTestId("row-org");
    await expect(rows.first()).toBeVisible();

    const orgNames = await rows.allTextContents();
    const hasAcme   = orgNames.some((n) => n.toLowerCase().includes("acme"));
    const hasGlobex = orgNames.some((n) => n.toLowerCase().includes("globex"));
    expect(hasAcme).toBe(true);
    expect(hasGlobex).toBe(true);
  });

  test("org filter shows only selected org's rows", async ({ page }) => {
    await signIn(page, "superAdmin");
    await page.goto("/admin");

    // Click the Acme filter tab (OrgFilterTabs renders plain buttons).
    await page.getByRole("button", { name: "Acme Inc.", exact: true }).click();

    const orgCells = await page.getByTestId("row-org").allTextContents();
    // Every visible row should belong to Acme.
    for (const text of orgCells) {
      expect(text.toLowerCase()).toContain("acme");
    }
  });

  test("non-super-admin cannot access /admin", async ({ page }) => {
    await signIn(page, "acmeMember");
    await page.goto("/admin");
    // requireSuperAdmin() in the layout throws — admin table must not render.
    await expect(page.getByTestId("row-org")).toHaveCount(0);
    await signOut(page);
  });
});
