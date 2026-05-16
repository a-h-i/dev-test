import { Page } from "@playwright/test";
import { clerk } from "@clerk/testing/playwright";

type Persona = "acmeMember" | "globexMember" | "superAdmin";

const personas = {
  acmeMember: {
    email:    process.env.CLERK_E2E_ACME_EMAIL!,
    password: process.env.CLERK_E2E_ACME_PASSWORD!,
    orgId:    process.env.CLERK_E2E_ACME_ORG_ID ?? null,
  },
  globexMember: {
    email:    process.env.CLERK_E2E_GLOBEX_EMAIL!,
    password: process.env.CLERK_E2E_GLOBEX_PASSWORD!,
    orgId:    process.env.CLERK_E2E_GLOBEX_ORG_ID ?? null,
  },
  superAdmin: {
    email:    process.env.CLERK_E2E_SUPER_EMAIL!,
    password: process.env.CLERK_E2E_SUPER_PASSWORD!,
    orgId:    null,
  },
} as const;

export async function signIn(page: Page, persona: Persona) {
  const { email, password, orgId } = personas[persona];
  await page.goto("/sign-in");
  await clerk.signIn({
    page,
    signInParams: { strategy: "password", identifier: email, password },
  });
  // Set the active org via Clerk's client-side API so the session has the
  // right orgId before we navigate to a protected route.
  if (orgId) {
    await page.waitForFunction(() => !!(window as unknown as { Clerk?: { loaded?: boolean } }).Clerk?.loaded);
    await page.evaluate(async (id: string) => {
      await (window as unknown as { Clerk?: { setActive: (opts: { organization: string }) => Promise<void> } }).Clerk?.setActive({ organization: id });
    }, orgId);
  }
  await page.goto("/requests");
  await page.waitForURL(/\/requests/);
}

export async function signOut(page: Page) {
  await clerk.signOut({ page });
}
