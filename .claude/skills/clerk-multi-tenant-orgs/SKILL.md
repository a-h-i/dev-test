---
name: clerk-multi-tenant-orgs
description: Use this skill whenever you're working on authentication, authorization, organizations, the org switcher, role checks, the super-admin flag, or impersonation. This is the auth backbone of the Request Hub — load it whenever a feature requires "is this user signed in / in an org / an admin / a super-admin." Covers Clerk setup, the two test companies, the `org:admin` / `org:member` Clerk roles, the `super_admin` flag stored on user `publicMetadata`, the `requireUser` / `requireOrg` / `requireSuperAdmin` helpers, the `<OrganizationSwitcher>` component, and the basic impersonation pattern.
---

# Clerk Multi-Tenant Orgs

Auth is the highest-risk surface in this brief. Tenant leaks, missed role checks, and a broken org switch are all ways to fail the grading. Read this carefully.

## The model

Three role layers, two storage locations:

| Role | Where it lives | Cross-tenant? |
|---|---|---|
| `org:member` | Clerk org membership role | No — scoped to one org |
| `org:admin` | Clerk org membership role | No — scoped to one org |
| `super_admin` | `user.publicMetadata.super_admin: true` on Clerk User | **Yes** — operates outside any org |

`super_admin` is intentionally **not** a Clerk org role. Super-admins are Ladd & Co. operators who need to view across all tenants. If you tried to model super-admin as an org role, you'd have to put them in every org — that's wrong.

## Setup checklist

In the Clerk Dashboard:

1. Create the application.
2. **Organizations → Settings → Enable organizations**.
3. **Organizations → Roles**: confirm `org:admin` and `org:member` exist (defaults).
4. Create two test orgs: "Acme Inc." and "Globex Corp." — these are the two tenants the grader will switch between.
5. Create three users:
   - `member@acme.test` → member of Acme
   - `admin@acme.test` → admin of Acme, member of Globex (so we can test role differences cross-org)
   - `super@laddco.test` → not a member of any org (or member of one, doesn't matter); set `publicMetadata.super_admin = true` from the dashboard
6. Note the keys: `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`.

In code:

```bash
pnpm add @clerk/nextjs
```

## Root layout: ClerkProvider

```tsx
// src/app/layout.tsx
import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import "./globals.css";

export const metadata: Metadata = {
  title: "Request Hub",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <ClerkProvider>
      <html lang="en">
        <body>{children}</body>
      </html>
    </ClerkProvider>
  );
}
```

## proxy.ts

Already covered in `nextjs16-app-conventions`. Reproduced here for completeness because the `isPublicRoute` set is auth's responsibility:

```ts
// src/proxy.ts
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const isPublicRoute = createRouteMatcher([
  "/",
  "/sign-in(.*)",
  "/sign-up(.*)",
  "/api/webhooks/(.*)",  // signed by Linear, not by Clerk
]);

export default clerkMiddleware(async (auth, req) => {
  if (!isPublicRoute(req)) await auth.protect();
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
    "/__clerk/(.*)",
  ],
};
```

## The auth helpers

This file is the only place server code should call Clerk's `auth()` directly. Everything else uses these helpers, which give us a single chokepoint for tenant isolation.

```ts
// src/lib/auth.ts
import { auth, clerkClient } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

export class AuthError extends Error {
  constructor(message: string, public statusCode: number = 401) {
    super(message);
  }
}

/** User must be signed in. Returns Clerk userId. */
export async function requireUser() {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");
  return { userId };
}

/** User must be signed in AND have an active organization. Returns userId, orgId, orgRole. */
export async function requireOrg() {
  const { userId, orgId, orgRole } = await auth();
  if (!userId) redirect("/sign-in");
  if (!orgId) redirect("/select-org");
  return { userId, orgId, orgRole: orgRole ?? "org:member" };
}

/** User must be signed in AND be an admin in their active org. */
export async function requireOrgAdmin() {
  const ctx = await requireOrg();
  if (ctx.orgRole !== "org:admin") {
    throw new AuthError("Admin role required", 403);
  }
  return ctx;
}

/** User must be a super-admin. Cross-tenant. Reads `publicMetadata.super_admin`. */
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

/** Helper for components that want to know if the current user is super-admin without throwing. */
export async function isSuperAdmin(): Promise<boolean> {
  const { userId } = await auth();
  if (!userId) return false;
  const client = await clerkClient();
  const user = await client.users.getUser(userId);
  return user.publicMetadata?.super_admin === true;
}
```

Three things to notice:
1. `requireOrg` redirects to `/select-org` if the user is signed in but has no active org. We need a small page that prompts them to use the `<OrganizationSwitcher>`.
2. `requireSuperAdmin` does **not** require an org. That's the whole point of super-admin.
3. `AuthError` is thrown for role failures (403), not for missing sessions (which redirect). The route's `error.tsx` should render a "you can't access this" message when it sees `AuthError`.

## Layouts that gate access

```tsx
// src/app/(app)/layout.tsx
import { requireOrg } from "@/lib/auth";
import { AppShell } from "@/components/app-shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireOrg(); // redirects if no session or no active org
  return <AppShell>{children}</AppShell>;
}
```

```tsx
// src/app/(admin)/layout.tsx
import { requireSuperAdmin } from "@/lib/auth";
import { AdminShell } from "@/components/admin-shell";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireSuperAdmin(); // throws AuthError if not super
  return <AdminShell>{children}</AdminShell>;
}
```

## The org switcher

Place it in the app shell header. Clerk handles the entire UX (list of orgs, switching active org, creating new orgs).

```tsx
// src/components/app-shell.tsx
import { OrganizationSwitcher, UserButton } from "@clerk/nextjs";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col">
      <header className="flex items-center justify-between px-6 h-14 border-b">
        <div className="flex items-center gap-4">
          <span className="font-semibold">Request Hub</span>
          <OrganizationSwitcher
            hidePersonal
            afterSelectOrganizationUrl="/requests"
            afterCreateOrganizationUrl="/requests"
          />
        </div>
        <UserButton />
      </header>
      <main className="flex-1">{children}</main>
    </div>
  );
}
```

`hidePersonal` matters: we don't want the "Personal account" option, since this app is org-only.

`afterSelectOrganizationUrl` ensures switching orgs lands on `/requests` — important because the request list is org-scoped, and switching to another org while sitting on a stale list would show data that *doesn't belong to the new active org until the page revalidates*. Forcing a redirect avoids that flash.

## Reading auth in server components and actions

```ts
// In any server component or server action:
import { requireOrg } from "@/lib/auth";

export default async function RequestsPage() {
  const { orgId } = await requireOrg();
  const requests = await prisma.request.findMany({
    where: { orgId }, // ALWAYS scope by orgId
    orderBy: { createdAt: "desc" },
  });
  return <RequestList requests={requests} />;
}
```

## Reading auth on the client

You generally don't need to. Server components have all the data. If you must (e.g., conditional UI based on role):

```tsx
"use client";
import { useAuth, useOrganization } from "@clerk/nextjs";

export function AdminOnlyButton() {
  const { orgRole } = useAuth();
  if (orgRole !== "org:admin") return null;
  return <button>Update status</button>;
}
```

But the **server is the source of truth**. Client checks are UX hints, not security. Always re-check on the server when the action runs.

## Setting the super_admin flag

Two ways:

1. **Manual (recommended for the test orgs)** — Clerk Dashboard → Users → pick user → Metadata → Public metadata → set `{ "super_admin": true }`.
2. **Programmatic (for seeding):**

```ts
// scripts/set-super-admin.ts
import { clerkClient } from "@clerk/nextjs/server";

async function main() {
  const email = process.argv[2];
  if (!email) throw new Error("Usage: tsx scripts/set-super-admin.ts <email>");
  const client = await clerkClient();
  const users = await client.users.getUserList({ emailAddress: [email] });
  if (users.totalCount === 0) throw new Error(`No user found for ${email}`);
  const user = users.data[0];
  await client.users.updateUserMetadata(user.id, {
    publicMetadata: { ...user.publicMetadata, super_admin: true },
  });
  console.log(`✓ ${email} is now super_admin`);
}
main();
```

Run with: `pnpm tsx scripts/set-super-admin.ts super@laddco.test`

## Impersonation (basic, for admin dashboard)

The brief asks for "basic impersonation (view as another user)." This does NOT need to be Clerk's full impersonation product. A simple "view as" is enough.

Pattern:
- Super-admin clicks "View as Acme" in the admin dashboard.
- We set a cookie `viewing_org_id=<orgId>` (signed, http-only, short TTL).
- The admin dashboard's queries respect this cookie when scoping reads.
- A persistent banner across the top says "Viewing as Acme Inc. — [Stop]" so it's never silent.

```ts
// src/lib/impersonation.ts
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
    maxAge: 60 * 60, // 1h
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

In the admin dashboard's queries:

```ts
import { getImpersonatedOrgId } from "@/lib/impersonation";

const orgFilter = await getImpersonatedOrgId();
const requests = await prisma.request.findMany({
  where: orgFilter ? { orgId: orgFilter } : undefined,
  orderBy: { createdAt: "desc" },
});
```

The banner:

```tsx
// src/components/impersonation-banner.tsx
import { getImpersonatedOrgId } from "@/lib/impersonation";
import { stopImpersonation } from "@/server/actions/impersonation";

export async function ImpersonationBanner() {
  const orgId = await getImpersonatedOrgId();
  if (!orgId) return null;
  // fetch org name from Clerk for display…
  return (
    <div className="bg-amber-100 text-amber-900 px-4 py-2 flex items-center justify-between">
      <span>Viewing as <strong>{/* org name */}</strong></span>
      <form action={stopImpersonation}>
        <button className="underline">Stop</button>
      </form>
    </div>
  );
}
```

`cookies()` is async in v16 — `await cookies()` is required.

## Sign-in and sign-up pages

```tsx
// src/app/sign-in/[[...sign-in]]/page.tsx
import { SignIn } from "@clerk/nextjs";
export default function Page() {
  return (
    <div className="min-h-screen grid place-items-center">
      <SignIn />
    </div>
  );
}
```

```tsx
// src/app/sign-up/[[...sign-up]]/page.tsx
import { SignUp } from "@clerk/nextjs";
export default function Page() {
  return (
    <div className="min-h-screen grid place-items-center">
      <SignUp />
    </div>
  );
}
```

Clerk's prebuilt components handle email verification, password rules, and the "create your first organization" flow.

## /select-org page

A thin page for users with a session but no active org:

```tsx
// src/app/select-org/page.tsx
import { OrganizationList } from "@clerk/nextjs";

export default function SelectOrgPage() {
  return (
    <div className="min-h-screen grid place-items-center p-6">
      <OrganizationList
        afterSelectOrganizationUrl="/requests"
        afterCreateOrganizationUrl="/requests"
      />
    </div>
  );
}
```

This is what `requireOrg()` redirects to.

## Common mistakes

- **Using `auth().userId` and trusting `formData.get("orgId")`** — this is the classic tenant-leak. The `orgId` MUST come from the session.
- **Forgetting `await` on `auth()`** — in the latest Clerk SDK for Next.js 16, `auth()` returns a Promise. `auth().userId` will be undefined.
- **`requireOrg()` on the admin layout** — would scope the super-admin to one org, defeating the cross-tenant view. Use `requireSuperAdmin()` for `(admin)` group.
- **Putting the org switcher inside a route segment instead of the shell** — switching orgs causes navigation; the switcher must remain mounted across the navigation, which means it has to live in the layout.
- **Storing `super_admin` in the JWT/session** — Clerk's session token doesn't surface custom claims by default. Read it from `clerkClient.users.getUser()` server-side. (You can configure session claims, but for this brief the metadata read is fine.)
- **No banner during impersonation** — the brief says "basic impersonation" not "secret impersonation." A visible banner is part of basic correctness.
- **Letting Linear's webhook be auth-protected** — `/api/webhooks/linear` must be in `isPublicRoute`. Verified by HMAC, not Clerk.
