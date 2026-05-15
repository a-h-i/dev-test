# Phase 3: Clerk Auth & Proxy

> **Status:** - [ ] Complete

**Goal:** Wire Clerk into the Next.js app, write the auth helper layer (`requireUser`, `requireOrg`, `requireSuperAdmin`), protect all non-public routes via `proxy.ts`, and create the sign-in/sign-up/select-org pages.

**Prerequisite:** Phase 2 complete. Clerk app created with orgs enabled. Keys in `.env.local`.

---

## Clerk Dashboard Setup (one-time manual steps)

- [ ] **A. Create a Clerk application**
  - Dashboard → "Create application" → enable **Email + Password** sign-in.
  - Organizations → Settings → **Enable organizations**.
  - Confirm `org:admin` and `org:member` roles exist (Clerk defaults).

- [ ] **B. Create two test organizations**
  - "Acme Inc." — copy its **Organization ID** (`org_...`) into `SEED_ACME_ORG_ID` in `.env.local`.
  - "Globex Corp." — copy its ID into `SEED_GLOBEX_ORG_ID`.

- [ ] **C. Create three test users**
  | Email | Org membership | Notes |
  |---|---|---|
  | `member@acme.example.com` | Acme — `org:member` | Standard tenant user |
  | `admin@acme.example.com` | Acme — `org:admin` | Can do manual status updates |
  | `super@laddco.example.com` | None required | Set `publicMetadata.super_admin = true` via Dashboard → Users → Metadata |

  Copy `member@acme.example.com`'s **User ID** into `SEED_ACME_USER_ID`, and create a matching Globex user for `SEED_GLOBEX_USER_ID`.

- [ ] **D. Copy Clerk keys into `.env.local`**
  ```bash
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
  CLERK_SECRET_KEY=sk_test_...
  ```

---

## Files Created / Modified

| Action | Path |
|---|---|
| Create | `src/proxy.ts` |
| Create | `src/lib/auth.ts` |
| Create | `src/lib/impersonation.ts` |
| Modify | `src/app/layout.tsx` |
| Create | `src/app/sign-in/[[...sign-in]]/page.tsx` |
| Create | `src/app/sign-up/[[...sign-up]]/page.tsx` |
| Create | `src/app/select-org/page.tsx` |
| Create | `src/app/page.tsx` (root redirect) |
| Create | `scripts/set-super-admin.ts` |

---

## Steps

- [ ] **1. Write `src/proxy.ts`** (Next.js 16 — replaces `middleware.ts`)
  ```ts
  import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

  const isPublicRoute = createRouteMatcher([
    "/",
    "/sign-in(.*)",
    "/sign-up(.*)",
    "/select-org(.*)",
    "/api/webhooks/(.*)",  // Linear — verified by HMAC, not Clerk
  ]);

  export default clerkMiddleware(async (auth, req) => {
    if (!isPublicRoute(req)) {
      await auth.protect();
    }
  });

  export const config = {
    matcher: [
      "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
      "/(api|trpc)(.*)",
      "/__clerk/(.*)",
    ],
  };
  ```

- [ ] **2. Write `src/lib/auth.ts`**
  ```ts
  import { auth, clerkClient } from "@clerk/nextjs/server";
  import { redirect } from "next/navigation";

  export class AuthError extends Error {
    constructor(message: string, public statusCode: number = 401) {
      super(message);
    }
  }

  export async function requireUser() {
    const { userId } = await auth();
    if (!userId) redirect("/sign-in");
    return { userId };
  }

  export async function requireOrg() {
    const { userId, orgId, orgRole } = await auth();
    if (!userId) redirect("/sign-in");
    if (!orgId) redirect("/select-org");
    return { userId, orgId, orgRole: orgRole ?? "org:member" };
  }

  export async function requireOrgAdmin() {
    const ctx = await requireOrg();
    if (ctx.orgRole !== "org:admin") {
      throw new AuthError("Admin role required", 403);
    }
    return ctx;
  }

  export async function requireSuperAdmin() {
    const { userId } = await auth();
    if (!userId) redirect("/sign-in");
    const client = await clerkClient();
    const user = await client.users.getUser(userId);
    if (user.publicMetadata?.super_admin !== true) {
      throw new AuthError("Super-admin required", 403);
    }
    return { userId };
  }

  export async function isSuperAdmin(): Promise<boolean> {
    const { userId } = await auth();
    if (!userId) return false;
    const client = await clerkClient();
    const user = await client.users.getUser(userId);
    return user.publicMetadata?.super_admin === true;
  }
  ```

- [ ] **3. Write `src/lib/impersonation.ts`**
  ```ts
  import { cookies } from "next/headers";
  import { requireSuperAdmin } from "./auth";

  const COOKIE = "viewing_org_id";

  export async function startImpersonation(orgId: string) {
    await requireSuperAdmin();
    const jar = await cookies();
    jar.set(COOKIE, orgId, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 60,
      path: "/",
    });
  }

  export async function stopImpersonation() {
    const jar = await cookies();
    jar.delete(COOKIE);
  }

  export async function getImpersonatedOrgId(): Promise<string | null> {
    const jar = await cookies();
    return jar.get(COOKIE)?.value ?? null;
  }
  ```

- [ ] **4. Update `src/app/layout.tsx`** (add ClerkProvider and Sonner Toaster)
  ```tsx
  import type { Metadata } from "next";
  import { ClerkProvider } from "@clerk/nextjs";
  import { Toaster } from "@/components/ui/sonner";
  import "./globals.css";

  export const metadata: Metadata = {
    title: "Request Hub",
    description: "Submit and track work requests",
  };

  export default function RootLayout({
    children,
  }: {
    children: React.ReactNode;
  }) {
    return (
      <ClerkProvider>
        <html lang="en">
          <body className="antialiased">
            {children}
            <Toaster richColors position="top-right" />
          </body>
        </html>
      </ClerkProvider>
    );
  }
  ```

- [ ] **5. Write `src/app/page.tsx`** (root redirect)
  ```tsx
  import { redirect } from "next/navigation";
  import { auth } from "@clerk/nextjs/server";

  export default async function RootPage() {
    const { userId } = await auth();
    if (userId) {
      redirect("/requests");
    }
    redirect("/sign-in");
  }
  ```

- [ ] **6. Write `src/app/sign-in/[[...sign-in]]/page.tsx`**
  ```tsx
  import { SignIn } from "@clerk/nextjs";

  export default function SignInPage() {
    return (
      <div className="min-h-screen grid place-items-center bg-background">
        <SignIn />
      </div>
    );
  }
  ```

- [ ] **7. Write `src/app/sign-up/[[...sign-up]]/page.tsx`**
  ```tsx
  import { SignUp } from "@clerk/nextjs";

  export default function SignUpPage() {
    return (
      <div className="min-h-screen grid place-items-center bg-background">
        <SignUp />
      </div>
    );
  }
  ```

- [ ] **8. Write `src/app/select-org/page.tsx`**
  ```tsx
  import { OrganizationList } from "@clerk/nextjs";

  export default function SelectOrgPage() {
    return (
      <div className="min-h-screen grid place-items-center bg-background p-6">
        <OrganizationList
          afterSelectOrganizationUrl="/requests"
          afterCreateOrganizationUrl="/requests"
        />
      </div>
    );
  }
  ```

- [ ] **9. Write `scripts/set-super-admin.ts`** (one-off helper to set the flag programmatically)
  ```ts
  import { clerkClient } from "@clerk/nextjs/server";

  async function main() {
    const email = process.argv[2];
    if (!email) throw new Error("Usage: tsx scripts/set-super-admin.ts <email>");
    const client = await clerkClient();
    const { data: users, totalCount } = await client.users.getUserList({
      emailAddress: [email],
    });
    if (totalCount === 0) throw new Error(`No user found for ${email}`);
    const user = users[0];
    await client.users.updateUserMetadata(user.id, {
      publicMetadata: { ...user.publicMetadata, super_admin: true },
    });
    console.log(`✓ ${email} is now super_admin`);
  }

  main();
  ```
  Run with: `pnpm tsx scripts/set-super-admin.ts super@laddco.test`

- [ ] **10. Verify sign-in works end-to-end**
  ```bash
  pnpm dev
  ```
  - Visit `http://localhost:3000` — should redirect to `/sign-in`.
  - Sign in as `member@acme.test` — should redirect to `/requests` (404 for now, that's fine).
  - Visit `/admin` — should redirect to `/sign-in` (unauthenticated) or show 403 (authenticated non-super).

- [ ] **11. Commit**
  ```bash
  git add src/proxy.ts src/lib/auth.ts src/lib/impersonation.ts \
          src/app/layout.tsx src/app/page.tsx \
          src/app/sign-in src/app/sign-up src/app/select-org \
          scripts/
  git commit -m "feat: Clerk auth — proxy.ts, requireOrg/requireSuperAdmin helpers, auth pages"
  ```

---

## Playwright note
Auth tests come in Phase 12. At this phase, verify manually that the redirect chain works for each persona.

---

- [ ] **Phase 3 complete** ✓