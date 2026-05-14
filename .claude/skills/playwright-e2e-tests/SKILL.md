---
name: playwright-e2e-tests
description: Use this skill when adding Playwright end-to-end tests for the Request Hub. This is the +3-point bonus item from the brief. Covers Playwright setup with Next.js 16, the Clerk testing pattern (test users, programmatic sign-in, the testing token), the tenant-isolation test that org A cannot see org B's requests, the submission flow, and the admin cross-tenant view test.
---

# Playwright E2E Tests

The bonus item the brief assigns +3 points to. The most valuable test you can write here is **tenant isolation** — it proves the most important property of the system in a way that documentation alone cannot.

## Setup

```bash
pnpm dlx create-playwright@latest --quiet
# answer:
#   - tests directory: tests/e2e
#   - GitHub Actions: yes
#   - install browsers: yes (chromium is enough for this brief)
```

This generates `playwright.config.ts` and a starter `tests/e2e/example.spec.ts`. Delete the example.

```bash
pnpm add -D @playwright/test @clerk/testing
```

`@clerk/testing` provides programmatic sign-in helpers and the testing token bypass that lets us script auth without typing into Clerk's hosted sign-in form.

## playwright.config.ts

```ts
// playwright.config.ts
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,         // Linear/Pusher writes are not isolated; run serially
  workers: 1,                   // for the same reason
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",

  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },

  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
  ],

  // Boot the dev server for local runs; in CI you bring up the app yourself.
  webServer: process.env.CI
    ? undefined
    : {
        command: "pnpm dev",
        url: "http://localhost:3000",
        reuseExistingServer: true,
        timeout: 120_000,
      },
});
```

`fullyParallel: false` and `workers: 1` matter because:
- Tests share a Linear team (creating issues during tests pollutes the workspace).
- Pusher's connection limit on the free tier is small.
- Tenant isolation tests intentionally read what other tests wrote.

For higher parallelism you'd need per-test Linear teams and database isolation; out of scope for this brief.

## Test users and global setup

Use Clerk's testing mode. In the Clerk dashboard, **Configure → Restrictions → Allow all email addresses** for the test instance — the alternative is to whitelist `+clerk_test@yourdomain` patterns.

Create three users in Clerk for tests:
- `e2e-acme-member@laddco.test` — member of "Acme Inc."
- `e2e-globex-member@laddco.test` — member of "Globex Corp."
- `e2e-super@laddco.test` — `publicMetadata.super_admin = true`, no org needed

Set passwords manually in the dashboard. Store them as env vars for tests:

```bash
# .env.test (committed, no real secrets — these are test-only Clerk users)
CLERK_E2E_ACME_EMAIL=e2e-acme-member@laddco.test
CLERK_E2E_ACME_PASSWORD=...
CLERK_E2E_ACME_ORG_ID=org_...
CLERK_E2E_GLOBEX_EMAIL=e2e-globex-member@laddco.test
CLERK_E2E_GLOBEX_PASSWORD=...
CLERK_E2E_GLOBEX_ORG_ID=org_...
CLERK_E2E_SUPER_EMAIL=e2e-super@laddco.test
CLERK_E2E_SUPER_PASSWORD=...

# Required for @clerk/testing's bypass
CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
```

Global setup retrieves a Clerk testing token so the rest of the suite can sign in without bot detection getting in the way:

```ts
// tests/e2e/global-setup.ts
import { clerkSetup } from "@clerk/testing/playwright";

export default async function globalSetup() {
  await clerkSetup();
}
```

Reference it in `playwright.config.ts`:

```ts
export default defineConfig({
  // ...
  globalSetup: require.resolve("./tests/e2e/global-setup"),
});
```

## Helper: sign in a user with a specific active org

```ts
// tests/e2e/helpers/auth.ts
import { Page, expect } from "@playwright/test";
import { clerk } from "@clerk/testing/playwright";

type Persona = "acmeMember" | "globexMember" | "superAdmin";

const personas = {
  acmeMember: {
    email: process.env.CLERK_E2E_ACME_EMAIL!,
    password: process.env.CLERK_E2E_ACME_PASSWORD!,
    orgId: process.env.CLERK_E2E_ACME_ORG_ID!,
  },
  globexMember: {
    email: process.env.CLERK_E2E_GLOBEX_EMAIL!,
    password: process.env.CLERK_E2E_GLOBEX_PASSWORD!,
    orgId: process.env.CLERK_E2E_GLOBEX_ORG_ID!,
  },
  superAdmin: {
    email: process.env.CLERK_E2E_SUPER_EMAIL!,
    password: process.env.CLERK_E2E_SUPER_PASSWORD!,
    orgId: null,
  },
} as const;

export async function signIn(page: Page, persona: Persona) {
  const { email, password, orgId } = personas[persona];
  await page.goto("/sign-in");
  await clerk.signIn({
    page,
    signInParams: {
      strategy: "password",
      identifier: email,
      password,
    },
  });
  // For org users, ensure the right org is active.
  if (orgId) {
    // Clerk stores active org in session; @clerk/testing exposes setOrganization.
    await clerk.setOrganization?.({ page, organizationId: orgId });
  }
  await page.goto("/requests");
  await expect(page).toHaveURL(/\/requests/);
}

export async function signOut(page: Page) {
  await clerk.signOut({ page });
}
```

`@clerk/testing`'s API surface evolves; if `setOrganization` is named differently in the version you install, fall back to clicking the OrganizationSwitcher in the header.

## Test 1: Tenant isolation (the most important)

```ts
// tests/e2e/tenant-isolation.spec.ts
import { test, expect } from "@playwright/test";
import { signIn, signOut } from "./helpers/auth";

test.describe("Tenant isolation", () => {
  test("Acme cannot see Globex's requests", async ({ page }) => {
    // 1. Globex member submits a request with a unique title.
    const uniqueTitle = `Globex secret ${Date.now()}`;
    await signIn(page, "globexMember");
    await page.goto("/requests/new");
    await page.getByLabel("Title").fill(uniqueTitle);
    await page.getByLabel("Description").fill("This must not leak to Acme.");
    await page.getByRole("button", { name: /submit/i }).click();
    await expect(page).toHaveURL(/\/requests/);
    await expect(page.getByText(uniqueTitle)).toBeVisible();

    await signOut(page);

    // 2. Acme member signs in. Globex's request must NOT appear.
    await signIn(page, "acmeMember");
    await page.goto("/requests");
    await expect(page.getByText(uniqueTitle)).toHaveCount(0);

    await signOut(page);
  });

  test("Acme cannot reach a Globex request by direct URL", async ({ page }) => {
    // Globex submits, capture the request ID.
    const uniqueTitle = `Globex direct-url test ${Date.now()}`;
    await signIn(page, "globexMember");
    await page.goto("/requests/new");
    await page.getByLabel("Title").fill(uniqueTitle);
    await page.getByLabel("Description").fill("Should not be reachable by Acme.");
    await page.getByRole("button", { name: /submit/i }).click();
    await expect(page.getByText(uniqueTitle)).toBeVisible();

    // Read the Globex request's URL from the row link
    const link = page.getByRole("link", { name: new RegExp(uniqueTitle) });
    const href = await link.getAttribute("href");
    expect(href).toBeTruthy();

    await signOut(page);

    // Acme tries to access it directly.
    await signIn(page, "acmeMember");
    await page.goto(href!);
    // Either 404 or redirect to /requests with no leaked content.
    await expect(page.getByText(uniqueTitle)).toHaveCount(0);
  });
});
```

This is the single most valuable test in the suite. Mention it in the Loom — "I wrote a Playwright test specifically for tenant isolation because that's where this brief is most often failed."

## Test 2: Submission flow

```ts
// tests/e2e/submit-request.spec.ts
import { test, expect } from "@playwright/test";
import { signIn } from "./helpers/auth";

test("submitting a request adds it to the list", async ({ page }) => {
  await signIn(page, "acmeMember");
  await page.goto("/requests/new");

  const title = `Test request ${Date.now()}`;
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Category").click();
  await page.getByRole("option", { name: "Bug" }).click();
  await page.getByLabel("Description").fill("Repro steps: …");
  await page.getByRole("button", { name: /submit/i }).click();

  await expect(page).toHaveURL(/\/requests/);
  await expect(page.getByText(title)).toBeVisible();
  // Brand-new request lands as PENDING.
  const row = page.getByRole("listitem").filter({ hasText: title });
  await expect(row.getByText(/pending/i)).toBeVisible();
});
```

## Test 3: Admin cross-tenant view

```ts
// tests/e2e/admin-cross-tenant.spec.ts
import { test, expect } from "@playwright/test";
import { signIn } from "./helpers/auth";

test("super-admin sees requests from both Acme and Globex", async ({ page }) => {
  // Seed: each tenant submits one (or rely on seed.ts having done this).
  // For simplicity here, rely on prior tests / seed having data.

  await signIn(page, "superAdmin");
  await page.goto("/admin");

  // Page lists requests across orgs. Filter dropdown lets us switch.
  await expect(page.getByRole("heading", { name: /admin/i })).toBeVisible();

  // We expect rows for both orgs to appear.
  // The exact selector depends on the table — adjust to match the implementation.
  const allRows = page.getByRole("row");
  await expect(allRows.first()).toBeVisible();

  // Filter by Acme — Globex rows disappear.
  await page.getByRole("combobox", { name: /filter by org/i }).click();
  await page.getByRole("option", { name: /acme/i }).click();
  // No assertion on exact counts (data shifts between runs); just assert
  // that all visible rows belong to Acme.
  const orgCells = await page.getByTestId("row-org").allTextContents();
  for (const text of orgCells) {
    expect(text.toLowerCase()).toContain("acme");
  }
});
```

This test depends on the admin table exposing each row's org label as `data-testid="row-org"` — add that attribute in the admin row component.

## Test 4: Realtime status update (harder; optional)

True realtime testing is fiddly because it requires a webhook to fire mid-test. Two ways:

1. **Manual status update path.** Have an admin update status via the UI; a second tab signed in as a member of the same org should see the row update. Two browser contexts, both subscribed.

```ts
test("status update from admin propagates to member in real time", async ({ browser }) => {
  // Two contexts = two independent sessions.
  const memberContext = await browser.newContext();
  const adminContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  const adminPage = await adminContext.newPage();

  await signIn(memberPage, "acmeMember");
  await signIn(adminPage, "superAdmin");

  // Member submits a request.
  await memberPage.goto("/requests/new");
  const title = `Realtime test ${Date.now()}`;
  await memberPage.getByLabel("Title").fill(title);
  await memberPage.getByLabel("Description").fill("realtime");
  await memberPage.getByRole("button", { name: /submit/i }).click();
  await expect(memberPage.getByText(title)).toBeVisible();

  // Member stays on /requests, expecting a live update.
  // Admin opens the same request, marks it In Progress.
  await adminPage.goto("/admin");
  await adminPage.getByText(title).click();
  await adminPage.getByRole("button", { name: /set in progress/i }).click();

  // Member's row shows IN_PROGRESS without a manual reload.
  const memberRow = memberPage.getByRole("listitem").filter({ hasText: title });
  await expect(memberRow.getByText(/in progress/i)).toBeVisible({ timeout: 10_000 });
});
```

2. **Linear webhook path.** Skip in tests; mention in Loom that the manual-status path exercises the same Pusher pipeline.

## CI integration

The brief offers +2 for GitHub Actions. Combined with Playwright, here's a minimal workflow:

```yaml
# .github/workflows/ci.yml
name: CI
on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16
        env:
          POSTGRES_PASSWORD: postgres
          POSTGRES_DB: requesthub_test
        ports: ["5432:5432"]
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5

    env:
      DATABASE_URL: postgresql://postgres:postgres@localhost:5432/requesthub_test
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: ${{ secrets.CLERK_PUBLISHABLE_KEY }}
      CLERK_SECRET_KEY: ${{ secrets.CLERK_SECRET_KEY }}
      LINEAR_API_KEY: ${{ secrets.LINEAR_API_KEY }}
      LINEAR_TEAM_ID: ${{ secrets.LINEAR_TEAM_ID }}
      LINEAR_WEBHOOK_SECRET: ${{ secrets.LINEAR_WEBHOOK_SECRET }}
      PUSHER_APP_ID: ${{ secrets.PUSHER_APP_ID }}
      PUSHER_KEY: ${{ secrets.PUSHER_KEY }}
      PUSHER_SECRET: ${{ secrets.PUSHER_SECRET }}
      PUSHER_CLUSTER: ${{ secrets.PUSHER_CLUSTER }}
      NEXT_PUBLIC_PUSHER_KEY: ${{ secrets.PUSHER_KEY }}
      NEXT_PUBLIC_PUSHER_CLUSTER: ${{ secrets.PUSHER_CLUSTER }}
      CLERK_E2E_ACME_EMAIL: ${{ secrets.CLERK_E2E_ACME_EMAIL }}
      # ...rest of CLERK_E2E_* secrets

    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with: { version: 9 }
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm prisma migrate deploy
      - run: pnpm exec playwright install --with-deps chromium
      - run: pnpm build
      - run: pnpm start &
      - run: npx wait-on http://localhost:3000
      - run: pnpm test:e2e
        env: { PLAYWRIGHT_BASE_URL: http://localhost:3000 }
      - if: failure()
        uses: actions/upload-artifact@v4
        with:
          name: playwright-report
          path: playwright-report/
```

Add the npm script:

```json
{
  "scripts": {
    "test:e2e": "playwright test"
  }
}
```

## Common mistakes

- **Tests that share data without realizing it** — running `submit-request.spec.ts` after `tenant-isolation.spec.ts` may double-count. Either reset the DB between runs or use timestamps in titles.
- **Trying to type into Clerk's hosted sign-in iframe** — bot detection will block you intermittently. Use `@clerk/testing` for auth.
- **Parallel workers + shared Linear team** — issues collide, status assertions become flaky. Keep `workers: 1` for this brief.
- **Asserting on text that can change with timezone** — relative times like "2 minutes ago" drift. Assert on stable text (titles, status labels) not timestamps.
- **Not exposing test selectors** — `data-testid="row-org"` and similar make tests resilient. Without them, you're chasing class names that the design will change.
- **Realtime test with `{ timeout: 5000 }`** — Pusher's first-message latency can spike; give 10–15s for the realtime assertion.
- **Forgetting `await` on `expect()` in some places** — Playwright's `expect` is async for actionability assertions. Lint with `@playwright/eslint-plugin` if possible.
