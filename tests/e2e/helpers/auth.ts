import { Page } from "@playwright/test";
import { clerk } from "@clerk/testing/playwright";

type Persona = "acmeMember" | "globexMember" | "superAdmin";

const personas = {
  acmeMember: {
    email:   process.env.CLERK_E2E_ACME_EMAIL!,
    orgId:   process.env.CLERK_E2E_ACME_ORG_ID ?? null,
    landUrl: "/requests",
  },
  globexMember: {
    email:   process.env.CLERK_E2E_GLOBEX_EMAIL!,
    orgId:   process.env.CLERK_E2E_GLOBEX_ORG_ID ?? null,
    landUrl: "/requests",
  },
  superAdmin: {
    email: process.env.CLERK_E2E_SUPER_EMAIL!,
    // Added to Acme so Clerk's "require org" gate is satisfied.
    // The admin dashboard only checks super_admin metadata — the active org is irrelevant.
    orgId:   process.env.CLERK_E2E_ACME_ORG_ID ?? null,
    landUrl: "/admin",
  },
} as const;

type ClerkWindow = { Clerk?: { user?: unknown; setActive: (opts: { organization: string }) => Promise<void> } };

export async function signIn(page: Page, persona: Persona) {
  const { email, orgId, landUrl } = personas[persona];
  await page.goto("/sign-in");
  // Use emailAddress so @clerk/testing creates a server-side sign-in token via
  // the Clerk Backend API. This is more reliable than the password strategy,
  // which depends on Clerk.client being initialized before it runs.
  await clerk.signIn({ page, emailAddress: email });

  if (orgId) {
    await page.evaluate(async (id: string) => {
      await (window as unknown as ClerkWindow).Clerk?.setActive({ organization: id });
    }, orgId);
  }
  await page.goto(landUrl);
  await page.waitForURL(new RegExp(landUrl));
}

export async function signOut(page: Page) {
  await clerk.signOut({ page });
}
