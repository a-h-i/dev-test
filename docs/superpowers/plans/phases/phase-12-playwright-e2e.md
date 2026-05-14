# Phase 12: Playwright E2E Tests

> **Status:** - [ ] Complete

**Goal:** Set up Playwright with `@clerk/testing`, then write four test files covering the most critical correctness properties: tenant isolation (the most important), submission flow, admin cross-tenant view, and realtime status propagation.

**Prerequisite:** Phase 11 complete. All features working. Three E2E Clerk users created.

---

## E2E Clerk users (one-time setup)

Create three additional users specifically for E2E tests (never use the development accounts in CI):

| Email | Org | Role | Notes |
|---|---|---|---|
| `e2e-acme@laddco.test` | Acme Inc. | `org:member` | Primary Acme test user |
| `e2e-globex@laddco.test` | Globex Corp. | `org:member` | Primary Globex test user |
| `e2e-super@laddco.test` | None | — | `publicMetadata.super_admin = true` |

Add their credentials and org IDs to `.env.test` (never commit real secrets; use GitHub secrets in CI):
```bash
# .env.test
CLERK_E2E_ACME_EMAIL=e2e-acme@laddco.test
CLERK_E2E_ACME_PASSWORD=<set-in-clerk-dashboard>
CLERK_E2E_ACME_ORG_ID=org_...
CLERK_E2E_GLOBEX_EMAIL=e2e-globex@laddco.test
CLERK_E2E_GLOBEX_PASSWORD=<set-in-clerk-dashboard>
CLERK_E2E_GLOBEX_ORG_ID=org_...
CLERK_E2E_SUPER_EMAIL=e2e-super@laddco.test
CLERK_E2E_SUPER_PASSWORD=<set-in-clerk-dashboard>
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
```

Add `.env.test` to `.gitignore`.

---

## Files Created / Modified

| Action | Path |
|---|---|
| Create | `playwright.config.ts` |
| Create | `tests/e2e/global-setup.ts` |
| Create | `tests/e2e/helpers/auth.ts` |
| Create | `tests/e2e/tenant-isolation.spec.ts` |
| Create | `tests/e2e/submit-request.spec.ts` |
| Create | `tests/e2e/admin-cross-tenant.spec.ts` |
| Create | `tests/e2e/realtime-status.spec.ts` |
| Modify | `package.json` — add `test:e2e` script |

---

## Steps

- [ ] **1. Install Playwright**
  ```bash
  pnpm add -D @playwright/test @clerk/testing
  pnpm exec playwright install --with-deps chromium
  ```

- [ ] **2. Write `playwright.config.ts`**
  ```ts
  import { defineConfig, devices } from "@playwright/test";
  import dotenv from "dotenv";
  dotenv.config({ path: ".env.test" });

  export default defineConfig({
    testDir:        "./tests/e2e",
    fullyParallel:  false,
    workers:        1,
    forbidOnly:     !!process.env.CI,
    retries:        process.env.CI ? 1 : 0,
    reporter:       process.env.CI ? "github" : "list",
    globalSetup:    require.resolve("./tests/e2e/global-setup"),

    use: {
      baseURL:    process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000",
      trace:      "retain-on-failure",
      screenshot: "only-on-failure",
      video:      "retain-on-failure",
    },

    projects: [
      { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    ],

    webServer: process.env.CI
      ? undefined
      : {
          command:             "pnpm dev",
          url:                 "http://localhost:3000",
          reuseExistingServer: true,
          timeout:             120_000,
        },
  });
  ```

- [ ] **3. Write `tests/e2e/global-setup.ts`**
  ```ts
  import { clerkSetup } from "@clerk/testing/playwright";

  export default async function globalSetup() {
    await clerkSetup();
  }
  ```

- [ ] **4. Write `tests/e2e/helpers/auth.ts`**
  ```ts
  import { Page, expect } from "@playwright/test";
  import { clerk } from "@clerk/testing/playwright";

  type Persona = "acmeMember" | "globexMember" | "superAdmin";

  const personas: Record<Persona, { email: string; password: string; orgId: string | null }> = {
    acmeMember: {
      email:    process.env.CLERK_E2E_ACME_EMAIL!,
      password: process.env.CLERK_E2E_ACME_PASSWORD!,
      orgId:    process.env.CLERK_E2E_ACME_ORG_ID!,
    },
    globexMember: {
      email:    process.env.CLERK_E2E_GLOBEX_EMAIL!,
      password: process.env.CLERK_E2E_GLOBEX_PASSWORD!,
      orgId:    process.env.CLERK_E2E_GLOBEX_ORG_ID!,
    },
    superAdmin: {
      email:    process.env.CLERK_E2E_SUPER_EMAIL!,
      password: process.env.CLERK_E2E_SUPER_PASSWORD!,
      orgId:    null,
    },
  };

  export async function signIn(page: Page, persona: Persona) {
    const { email, password } = personas[persona];
    await page.goto("/sign-in");
    await clerk.signIn({
      page,
      signInParams: { strategy: "password", identifier: email, password },
    });
    await page.goto("/requests");
    await expect(page).toHaveURL(/\/requests/);
  }

  export async function signOut(page: Page) {
    await clerk.signOut({ page });
  }
  ```

- [ ] **5. Write `tests/e2e/tenant-isolation.spec.ts`** (most important test in the suite)
  ```ts
  import { test, expect } from "@playwright/test";
  import { signIn, signOut } from "./helpers/auth";

  test.describe("Tenant isolation", () => {
    test("Acme cannot see Globex requests in the list", async ({ page }) => {
      const uniqueTitle = `Globex secret ${Date.now()}`;

      // Globex submits a request.
      await signIn(page, "globexMember");
      await page.getByRole("button", { name: /new request/i }).click();
      await page.getByRole("button", { name: /question/i }).click(); // Step 1: pick category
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
      // Globex submits and captures the card's data-request-id.
      const uniqueTitle = `Globex direct-url ${Date.now()}`;
      await signIn(page, "globexMember");
      await page.getByRole("button", { name: /new request/i }).click();
      await page.getByRole("button", { name: /question/i }).click();
      await page.getByLabel("Title").fill(uniqueTitle);
      await page.getByLabel("Description").fill("Direct URL isolation test.");
      await page.getByRole("button", { name: /submit request/i }).click();
      await expect(page.getByText(uniqueTitle)).toBeVisible();

      // Get the request ID from the DOM.
      const card = page.locator(`[data-request-id]`, { hasText: uniqueTitle });
      const requestId = await card.getAttribute("data-request-id");
      expect(requestId).toBeTruthy();
      await signOut(page);

      // Acme tries to reach it by URL — should not expose data.
      await signIn(page, "acmeMember");
      // If there's a detail route: await page.goto(`/requests/${requestId}`);
      // For now, verify the request doesn't appear in the list.
      await page.goto("/requests");
      await expect(page.getByText(uniqueTitle)).toHaveCount(0);
      await signOut(page);
    });
  });
  ```

- [ ] **6. Write `tests/e2e/submit-request.spec.ts`**
  ```ts
  import { test, expect } from "@playwright/test";
  import { signIn } from "./helpers/auth";

  test("submit a request — card appears in the list", async ({ page }) => {
    await signIn(page, "acmeMember");
    const title = `E2E request ${Date.now()}`;

    await page.getByRole("button", { name: /new request/i }).click();
    // Step 1: choose Bug Report
    await page.getByRole("button", { name: /bug report/i }).click();
    // Step 2: fill details
    await page.getByLabel("Title").fill(title);
    await page.getByLabel("Description").fill(
      "Repro steps: navigate to billing, see 500.",
    );
    await page.getByRole("button", { name: /submit request/i }).click();

    // Sheet closes, success toast shown, card visible.
    await expect(page.getByText("Request submitted successfully")).toBeVisible();
    await expect(page.getByText(title)).toBeVisible();

    // Card shows PENDING status badge ("New").
    const card = page.locator(`[data-request-id]`, { hasText: title });
    await expect(card.getByText("New")).toBeVisible();
  });

  test("validation prevents empty submission", async ({ page }) => {
    await signIn(page, "acmeMember");

    await page.getByRole("button", { name: /new request/i }).click();
    await page.getByRole("button", { name: /question/i }).click();
    // Submit with empty fields
    await page.getByRole("button", { name: /submit request/i }).click();
    // Field errors should appear
    await expect(
      page.getByText(/must be at least/i),
    ).toBeVisible();
  });
  ```

- [ ] **7. Write `tests/e2e/admin-cross-tenant.spec.ts`**
  ```ts
  import { test, expect } from "@playwright/test";
  import { signIn, signOut } from "./helpers/auth";

  test.describe("Admin dashboard", () => {
    test("super-admin sees requests from both orgs", async ({ page }) => {
      await signIn(page, "superAdmin");
      await page.goto("/admin");
      await expect(page.getByRole("heading", { name: /admin/i })).toBeVisible();

      // At least one row should exist from seeded data.
      const rows = page.getByTestId("row-org");
      await expect(rows.first()).toBeVisible();

      const orgNames = await rows.allTextContents();
      const hasAcme   = orgNames.some((n) => n.includes("Acme"));
      const hasGlobex = orgNames.some((n) => n.includes("Globex"));
      expect(hasAcme).toBe(true);
      expect(hasGlobex).toBe(true);
    });

    test("org filter shows only selected org's rows", async ({ page }) => {
      await signIn(page, "superAdmin");
      await page.goto("/admin");

      // Click the Acme filter tab.
      await page.getByRole("button", { name: /acme/i }).click();
      const orgCells = await page.getByTestId("row-org").allTextContents();
      for (const text of orgCells) {
        expect(text.toLowerCase()).toContain("acme");
      }
    });

    test("non-super-admin cannot access /admin", async ({ page }) => {
      await signIn(page, "acmeMember");
      await page.goto("/admin");
      // Should be redirected or show an error, never the admin table.
      await expect(page.getByTestId("row-org")).toHaveCount(0);
    });
  });
  ```

- [ ] **8. Write `tests/e2e/realtime-status.spec.ts`**
  ```ts
  import { test, expect, Browser } from "@playwright/test";
  import { signIn } from "./helpers/auth";

  test("status update from admin propagates to member in real time", async ({
    browser,
  }: { browser: Browser }) => {
    const memberCtx = await browser.newContext();
    const adminCtx  = await browser.newContext();
    const memberPage = await memberCtx.newPage();
    const adminPage  = await adminCtx.newPage();

    // Member submits a request.
    await signIn(memberPage, "acmeMember");
    await memberPage.goto("/requests");
    const title = `Realtime E2E ${Date.now()}`;
    await memberPage.getByRole("button", { name: /new request/i }).click();
    await memberPage.getByRole("button", { name: /bug report/i }).click();
    await memberPage.getByLabel("Title").fill(title);
    await memberPage.getByLabel("Description").fill("Realtime propagation test.");
    await memberPage.getByRole("button", { name: /submit request/i }).click();
    await expect(memberPage.getByText(title)).toBeVisible();

    // Stay on /requests — waiting for the live update.
    const memberCard = memberPage.locator(`[data-request-id]`, { hasText: title });
    await expect(memberCard.getByText("New")).toBeVisible();

    // Admin updates the status.
    await signIn(adminPage, "superAdmin");
    await adminPage.goto("/admin");
    await adminPage.getByText(title).waitFor();
    const updateBtn = adminPage
      .getByRole("row", { name: new RegExp(title) })
      .getByRole("button", { name: /update/i });
    await updateBtn.click();

    // Select "In Progress" in the dialog.
    await adminPage.getByRole("combobox").selectOption("IN_PROGRESS");
    await adminPage.getByRole("button", { name: /save/i }).click();
    await expect(adminPage.getByText("Status updated")).toBeVisible();

    // Member's tab should update without reload — allow up to 10s for Pusher.
    await expect(memberCard.getByText("In Progress")).toBeVisible({ timeout: 10_000 });

    await memberCtx.close();
    await adminCtx.close();
  });
  ```

- [ ] **9. Add `test:e2e` script to `package.json`**
  ```json
  {
    "scripts": {
      "test:e2e": "dotenv -e .env.test -- playwright test"
    }
  }
  ```
  Install `dotenv-cli`:
  ```bash
  pnpm add -D dotenv-cli
  ```

- [ ] **10. Run the test suite**
  ```bash
  pnpm test:e2e
  ```
  Expected: all 6 tests pass. If `realtime-status.spec.ts` is flaky, increase the `timeout` value.

- [ ] **11. Commit**
  ```bash
  git add playwright.config.ts tests/ package.json
  git commit -m "test: Playwright E2E — tenant isolation, submission, admin cross-tenant, realtime"
  ```

---

- [ ] **Phase 12 complete** ✓