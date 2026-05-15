# Phase 4: App Shell & Layouts

> **Status:** - [x] Complete

**Goal:** Build the dark top-navigation bar that matches the Figma (black background, horizontal nav links, org switcher, user button), wire up the `(app)` and `(admin)` layout groups with their auth guards, and render a skeleton requests page so navigation is visible and testable.

**Prerequisite:** Phase 3 complete. Sign-in works.

---

## Figma reference

The nav bar is a full-width dark strip (~56px tall) containing:
- Left: logo icon + nav links (Home, Community, Company, Resources, **Requests** — underlined when active)
- Right: chat bubble icon, bell icon, user avatar circle

Below the nav, the page is off-white. The hero section (dark rounded card) and request list are rendered by the page component, not the shell.

---

## Files Created / Modified

| Action | Path |
|---|---|
| Create | `src/components/layout/app-shell.tsx` |
| Create | `src/components/layout/admin-shell.tsx` |
| Create | `src/components/layout/impersonation-banner.tsx` |
| Create | `src/app/(app)/layout.tsx` |
| Create | `src/app/(admin)/layout.tsx` |
| Create | `src/app/(app)/requests/page.tsx` (placeholder) |
| Create | `src/app/(app)/requests/loading.tsx` |
| Create | `src/app/(app)/requests/error.tsx` |
| Create | `src/app/(admin)/admin/page.tsx` (placeholder) |
| Create | `src/app/(admin)/admin/loading.tsx` |
| Create | `src/server/actions/impersonation.ts` |

---

## Steps

- [x] **1. Write `src/components/layout/app-shell.tsx`**
  ```tsx
  import Link from "next/link";
  import { OrganizationSwitcher, UserButton } from "@clerk/nextjs";
  import { MessageSquare, Bell, LayoutDashboard } from "lucide-react";

  const NAV_LINKS = [
    { href: "/", label: "Home" },
    { href: "/community", label: "Community" },
    { href: "/company", label: "Company" },
    { href: "/resources", label: "Resources" },
    { href: "/requests", label: "Requests" },
  ] as const;

  export function AppShell({ children }: { children: React.ReactNode }) {
    return (
      <div className="min-h-screen flex flex-col bg-[var(--background)]">
        <header
          className="flex items-center justify-between px-6 h-14 shrink-0"
          style={{ backgroundColor: "var(--nav-background)" }}
        >
          {/* Left: logo + nav */}
          <div className="flex items-center gap-6">
            <Link href="/requests" className="flex items-center gap-2">
              <div className="w-7 h-7 bg-white rounded flex items-center justify-center">
                <LayoutDashboard className="w-4 h-4 text-black" />
              </div>
            </Link>
            <nav className="hidden md:flex items-center gap-5">
              {NAV_LINKS.map(({ href, label }) => (
                <Link
                  key={href}
                  href={href}
                  className="text-sm font-medium text-[var(--nav-foreground)] opacity-70
                             hover:opacity-100 transition-opacity
                             data-[active=true]:opacity-100 data-[active=true]:underline
                             data-[active=true]:underline-offset-[18px]"
                >
                  {label}
                </Link>
              ))}
            </nav>
          </div>

          {/* Right: icons + org switcher + user */}
          <div className="flex items-center gap-3">
            <button className="text-[var(--nav-foreground)] opacity-70 hover:opacity-100">
              <MessageSquare className="w-5 h-5" />
            </button>
            <button className="text-[var(--nav-foreground)] opacity-70 hover:opacity-100">
              <Bell className="w-5 h-5" />
            </button>
            <OrganizationSwitcher
              hidePersonal
              afterSelectOrganizationUrl="/requests"
              afterCreateOrganizationUrl="/requests"
              appearance={{
                elements: {
                  organizationSwitcherTrigger:
                    "text-[var(--nav-foreground)] hover:bg-white/10 rounded px-2 py-1",
                },
              }}
            />
            <UserButton />
          </div>
        </header>

        <main className="flex-1">{children}</main>
      </div>
    );
  }
  ```

- [x] **2. Write `src/server/actions/impersonation.ts`**
  ```ts
  "use server";
  import { startImpersonation, stopImpersonation } from "@/lib/impersonation";
  import { revalidatePath } from "next/cache";

  export async function startImpersonationAction(orgId: string) {
    await startImpersonation(orgId);
    revalidatePath("/admin");
  }

  export async function stopImpersonationAction() {
    await stopImpersonation();
    revalidatePath("/admin");
  }
  ```

- [x] **3. Write `src/components/layout/impersonation-banner.tsx`**
  ```tsx
  import { getImpersonatedOrgId } from "@/lib/impersonation";
  import { stopImpersonationAction } from "@/server/actions/impersonation";

  export async function ImpersonationBanner() {
    const orgId = await getImpersonatedOrgId();
    if (!orgId) return null;

    return (
      <div className="bg-amber-100 border-b border-amber-200 px-6 py-2 flex items-center justify-between text-sm">
        <span className="text-amber-900 font-medium">
          Viewing as org: <code className="font-mono">{orgId}</code>
        </span>
        <form action={stopImpersonationAction}>
          <button
            type="submit"
            className="text-amber-700 underline underline-offset-2 hover:text-amber-900"
          >
            Stop viewing
          </button>
        </form>
      </div>
    );
  }
  ```

- [x] **4. Write `src/components/layout/admin-shell.tsx`**
  ```tsx
  import Link from "next/link";
  import { UserButton } from "@clerk/nextjs";
  import { ImpersonationBanner } from "./impersonation-banner";
  import { LayoutDashboard } from "lucide-react";

  export function AdminShell({ children }: { children: React.ReactNode }) {
    return (
      <div className="min-h-screen flex flex-col bg-[var(--background)]">
        <header
          className="flex items-center justify-between px-6 h-14 shrink-0"
          style={{ backgroundColor: "var(--nav-background)" }}
        >
          <div className="flex items-center gap-4">
            <Link href="/admin" className="flex items-center gap-2">
              <div className="w-7 h-7 bg-white rounded flex items-center justify-center">
                <LayoutDashboard className="w-4 h-4 text-black" />
              </div>
              <span className="text-sm font-semibold text-[var(--nav-foreground)]">
                Admin
              </span>
            </Link>
          </div>
          <UserButton />
        </header>
        <ImpersonationBanner />
        <main className="flex-1">{children}</main>
      </div>
    );
  }
  ```

- [x] **5. Write `src/app/(app)/layout.tsx`**
  ```tsx
  import { requireOrg } from "@/lib/auth";
  import { AppShell } from "@/components/layout/app-shell";

  export default async function AppLayout({
    children,
  }: {
    children: React.ReactNode;
  }) {
    await requireOrg(); // redirects to /sign-in or /select-org if needed
    return <AppShell>{children}</AppShell>;
  }
  ```

- [x] **6. Write `src/app/(admin)/layout.tsx`**
  ```tsx
  import { requireSuperAdmin } from "@/lib/auth";
  import { AdminShell } from "@/components/layout/admin-shell";

  export default async function AdminLayout({
    children,
  }: {
    children: React.ReactNode;
  }) {
    await requireSuperAdmin();
    return <AdminShell>{children}</AdminShell>;
  }
  ```

- [x] **7. Write placeholder `src/app/(app)/requests/page.tsx`**
  ```tsx
  import { requireOrg } from "@/lib/auth";

  export default async function RequestsPage() {
    const { orgId } = await requireOrg();
    return (
      <div className="p-6">
        <p className="text-muted-foreground text-sm">
          Requests for org <code>{orgId}</code> — coming in Phase 5.
        </p>
      </div>
    );
  }
  ```

- [x] **8. Write `src/app/(app)/requests/loading.tsx`**
  ```tsx
  import { Skeleton } from "@/components/ui/skeleton";

  export default function Loading() {
    return (
      <div className="p-6 space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-32 w-full rounded-lg" />
        ))}
      </div>
    );
  }
  ```

- [x] **9. Write `src/app/(app)/requests/error.tsx`**
  ```tsx
  "use client";
  import { Button } from "@/components/ui/button";

  export default function Error({
    error,
    reset,
  }: {
    error: Error & { digest?: string };
    reset: () => void;
  }) {
    return (
      <div className="p-6 flex flex-col items-start gap-4">
        <h2 className="text-lg font-semibold">Something went wrong</h2>
        <p className="text-sm text-muted-foreground">{error.message}</p>
        <Button onClick={reset} variant="outline" size="sm">
          Try again
        </Button>
      </div>
    );
  }
  ```

- [x] **10. Write placeholder `src/app/(admin)/admin/page.tsx`**
  ```tsx
  export default function AdminPage() {
    return (
      <div className="p-6">
        <h1 className="text-lg font-semibold mb-2">Admin Dashboard</h1>
        <p className="text-muted-foreground text-sm">Coming in Phase 10.</p>
      </div>
    );
  }
  ```

- [x] **11. Write `src/app/(admin)/admin/loading.tsx`**
  ```tsx
  import { Skeleton } from "@/components/ui/skeleton";

  export default function Loading() {
    return (
      <div className="p-6 space-y-3">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  }
  ```

- [x] **12. Verify shell renders correctly**
  ```bash
  pnpm dev
  ```
  Sign in as `member@acme.test` → should see the dark nav bar with nav links, org switcher, and user button. `/requests` renders the placeholder text. Sign in as `super@laddco.test` → `/admin` should render the admin shell.

- [x] **13. Commit**
  ```bash
  git add src/components/layout/ src/app/\(app\)/ src/app/\(admin\)/ \
          src/server/actions/impersonation.ts
  git commit -m "feat: app shell and layouts — dark nav, (app)/(admin) auth guards"
  ```

---

## Playwright note
No automated tests yet. Verify manually that:
- Unauthenticated user → redirected to `/sign-in`
- Authenticated non-super → `/admin` throws 403 (error boundary catches it)
- Super-admin → `/admin` shows admin shell

---

- [x] **Phase 4 complete** ✓