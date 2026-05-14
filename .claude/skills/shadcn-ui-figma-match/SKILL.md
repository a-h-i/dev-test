---
name: shadcn-ui-figma-match
description: Use this skill any time you're building or polishing UI — the submission form, request list, status badges, admin table, dialogs, mobile responsiveness, loading/empty/error states, or anything that needs to match the Figma file in the repo. Covers shadcn/ui setup on Next.js 16 + Tailwind v4, the specific components to install, the design-token discipline ("never hardcode hex"), the responsive checklist, and what "pixel-perfect" actually means in practice.
---

# shadcn/ui — Figma Match

The brief is explicit: "Match the design closely. Pixel-perfect execution shows you respect the product. Loose interpretation hurts the score." This is a graded dimension, not a stretch goal.

## Setup (Next.js 16 + Tailwind v4)

```bash
# from project root
pnpm dlx shadcn@latest init
```

Answer prompts:
- Style: **new-york**
- Base color: **neutral** (or whatever the Figma calls for — see "extracting tokens")
- CSS variables: **Yes**
- React Server Components: **Yes**

The init creates:
- `components.json` — config for the CLI
- `src/lib/utils.ts` — exports `cn()` for class merging
- Updates `src/app/globals.css` with `@import "tailwindcss";` and the OKLCH theme variables
- Adds `tailwindcss-animate` (or `tw-animate-css` in v4)

For Tailwind v4 specifically, `globals.css` looks like:

```css
@import "tailwindcss";
@import "tw-animate-css";

@custom-variant dark (&:is(.dark *));

:root {
  --background: oklch(1 0 0);
  --foreground: oklch(0.145 0 0);
  --primary: oklch(0.205 0 0);
  --primary-foreground: oklch(0.985 0 0);
  /* ... etc — fill in from Figma. See "extracting tokens" below. */
  --radius: 0.625rem;
}

.dark { /* dark variants */ }

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --radius-lg: var(--radius);
  --radius-md: calc(var(--radius) - 2px);
  --radius-sm: calc(var(--radius) - 4px);
}
```

Tailwind v4 gets theme tokens from `@theme inline`. Don't reach for `tailwind.config.ts` patterns — v4 is CSS-first.

## Components to install

For this app, install these up front so you don't context-switch later:

```bash
pnpm dlx shadcn@latest add \
  button input textarea select label \
  form card badge \
  table \
  dialog sheet alert-dialog \
  dropdown-menu \
  toast sonner \
  skeleton \
  tabs \
  separator \
  avatar
```

What each is used for in the build:

| Component | Where |
|---|---|
| `button`, `input`, `textarea`, `select`, `label`, `form` | Submission form |
| `card` | List items, empty states, admin metric cards |
| `badge` | Status pill (PENDING / IN_PROGRESS / DONE etc.) |
| `table` | Admin cross-tenant request table |
| `dialog` | Admin "manual status update" confirm |
| `sheet` | Mobile-only request detail panel (right side slide-in) |
| `alert-dialog` | "Stop impersonating" confirm |
| `dropdown-menu` | Row action menu (set status, copy Linear link, view in Linear) |
| `sonner` | Toast notifications for "request submitted", "status changed", connection errors |
| `skeleton` | Loading states |
| `tabs` | Admin page filters (All / Acme / Globex) |
| `avatar` | User initials in admin table |

## Extracting tokens from Figma

Open the Figma file in the repo. Look for:

1. **Color styles** — Figma has a Styles panel showing all defined colors. Each becomes a `--*` variable in `globals.css`. Use the OKLCH values if Figma exposes them; otherwise convert from hex via [oklch.com](https://oklch.com).
2. **Typography styles** — font family, sizes, weights, line heights for `display`, `h1`, `h2`, `body`, `caption`. Most projects use `next/font` for the family.
3. **Radius** — `--radius` controls the base; shadcn derives `lg/md/sm` from it (see `@theme inline` above).
4. **Spacing** — Tailwind's default 4px grid usually matches. If Figma uses 8px grid only, you don't need to change anything; just be disciplined about `p-2 / p-4 / p-6 / p-8`.

If the Figma uses a font that isn't in the default shadcn setup (e.g., Inter is default, but the Figma uses Geist or something custom), update `app/layout.tsx`:

```tsx
import { Inter } from "next/font/google";
const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
```

And in `globals.css`:

```css
@theme inline {
  --font-sans: var(--font-sans), ui-sans-serif, system-ui, sans-serif;
}
```

## Status badge pattern

Status appears in the list, the detail view, and the admin table. Make one component, use it everywhere.

```tsx
// src/components/requests/status-badge.tsx
import { cn } from "@/lib/utils";
import type { RequestStatus } from "@prisma/client";

const styles: Record<RequestStatus, string> = {
  PENDING:     "bg-amber-100 text-amber-900 border-amber-200",
  IN_PROGRESS: "bg-blue-100 text-blue-900 border-blue-200",
  BLOCKED:     "bg-rose-100 text-rose-900 border-rose-200",
  DONE:        "bg-emerald-100 text-emerald-900 border-emerald-200",
  CANCELLED:   "bg-zinc-100 text-zinc-700 border-zinc-200",
};

const labels: Record<RequestStatus, string> = {
  PENDING:     "Pending",
  IN_PROGRESS: "In progress",
  BLOCKED:     "Blocked",
  DONE:        "Done",
  CANCELLED:   "Cancelled",
};

export function StatusBadge({ status }: { status: RequestStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
        styles[status],
      )}
    >
      {labels[status]}
    </span>
  );
}
```

Replace these color classes with the exact ones from Figma. The structure stays the same.

## The submission form

Use shadcn's `form` (built on react-hook-form + zod) only if you want client-side validation. Given we're using server actions with Zod re-validation, a simpler form using just `Input` and `Label` plus `useActionState` is fine and arguably more idiomatic for Next.js 16.

```tsx
// src/components/requests/new-request-form.tsx
"use client";

import { useActionState } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { submitRequest, type SubmitState } from "@/server/actions/requests";

const initial: SubmitState = { status: "idle" };

export function NewRequestForm() {
  const [state, formAction, pending] = useActionState(submitRequest, initial);

  return (
    <form action={formAction} className="space-y-6">
      <div className="space-y-2">
        <Label htmlFor="title">Title</Label>
        <Input id="title" name="title" placeholder="Briefly describe the request" required />
        {state.status === "error" && state.fieldErrors?.title && (
          <p className="text-sm text-destructive">{state.fieldErrors.title[0]}</p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="category">Category</Label>
        <Select name="category" defaultValue="QUESTION">
          <SelectTrigger id="category"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="BUG">Bug</SelectItem>
            <SelectItem value="FEATURE">Feature</SelectItem>
            <SelectItem value="QUESTION">Question</SelectItem>
            <SelectItem value="OTHER">Other</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">Description</Label>
        <Textarea id="description" name="description" rows={6} required />
        {state.status === "error" && state.fieldErrors?.description && (
          <p className="text-sm text-destructive">{state.fieldErrors.description[0]}</p>
        )}
      </div>

      {state.status === "error" && !state.fieldErrors && (
        <p className="text-sm text-destructive">{state.message}</p>
      )}

      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? "Submitting…" : "Submit request"}
      </Button>
    </form>
  );
}
```

Note: `<Select>` with `name` does work for non-JS submission only via shadcn's wrapper which uses `<input type="hidden">` under the hood — verify in the rendered DOM. If not, lift to a `useState` and add a hidden input manually.

## Loading, empty, and error states

These three states are easy to forget and graded under "should feel like something a real startup would ship."

### Loading

`loading.tsx` per route segment. Use shadcn `Skeleton`:

```tsx
// src/app/(app)/requests/loading.tsx
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="p-6 space-y-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <Skeleton key={i} className="h-16 w-full rounded-lg" />
      ))}
    </div>
  );
}
```

### Empty

For a fresh org with no requests yet:

```tsx
// src/components/requests/empty-state.tsx
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import Link from "next/link";

export function RequestsEmpty() {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
      <div className="rounded-full bg-muted p-3 mb-4">
        <FileText className="h-6 w-6 text-muted-foreground" />
      </div>
      <h3 className="font-semibold mb-1">No requests yet</h3>
      <p className="text-sm text-muted-foreground mb-6 max-w-sm">
        Submit your first request and the operating team will pick it up.
      </p>
      <Button asChild>
        <Link href="/requests/new">New request</Link>
      </Button>
    </div>
  );
}
```

### Error

`error.tsx` per route segment. Already covered in `nextjs16-app-conventions`.

## Mobile responsive checklist

Brief says "responsive, mobile-friendly." Check these on a 375px-wide viewport:

- [ ] Nav bar collapses or wraps cleanly. Org switcher and user button stay accessible.
- [ ] Submission form: inputs full-width, label above input (default `space-y-2`).
- [ ] Request list: each row shows title + status pill + relative time. Linear identifier and category move to a second line under 640px.
- [ ] Admin table: switches to a stacked card view under 640px (table is unworkable on mobile). Or use horizontal scroll with a hint shadow.
- [ ] Dialogs: shadcn's defaults usually behave; verify on 375px that buttons aren't cropped.
- [ ] Connection pill: visible and not obscuring content.

The pattern for a table that becomes cards:

```tsx
{/* Desktop */}
<div className="hidden md:block">
  <Table>...</Table>
</div>
{/* Mobile */}
<div className="md:hidden space-y-3">
  {requests.map((r) => <RequestCard key={r.id} request={r} />)}
</div>
```

## Toast notifications

Use Sonner (shadcn now ships `sonner` instead of the deprecated `toast`).

```tsx
// src/app/layout.tsx
import { Toaster } from "@/components/ui/sonner";

// inside <body>:
<>
  {children}
  <Toaster richColors position="top-right" />
</>
```

```tsx
// at call site
import { toast } from "sonner";

toast.success("Request submitted");
toast.error("Couldn't update status. Please retry.");
```

Use toasts for: submission success/error, manual status update result, connection lost (offline pill is the persistent indicator; toast is the moment-of).

## "Pixel-perfect" — what to actually check

The grader is probably going to do a side-by-side. The five things that catch the eye:

1. **Spacing.** Compare gap between header and content, between rows, around buttons. Tailwind's spacing scale doesn't always land on Figma's exact px; pick the nearest and be consistent.
2. **Border radius.** A `rounded-md` where Figma has `rounded-lg` is one of the most visible mismatches. Set `--radius` correctly and use the semantic classes.
3. **Typography weights.** "Medium" vs "Semibold" looks different. Match font-weight exactly.
4. **Hover/focus states.** Buttons in Figma usually have a visible hover; preserve them. Don't strip `hover:` classes.
5. **Status colors.** Figma will have specific badge colors per status. Don't ship Tailwind defaults.

When in doubt, open Figma and the running app side-by-side at the same zoom. Don't trust memory.

## Common mistakes

- **Hardcoded hex colors in components** — breaks dark mode and design-token discipline. Always use `bg-primary`, `text-foreground`, `border-border`, etc., or extend the theme variables.
- **Using `tailwind.config.ts` patterns in Tailwind v4** — v4 is CSS-first via `@theme`. Old `theme.extend.colors` configs don't apply.
- **Skipping `loading.tsx` / `error.tsx`** — graded under "loading states, error boundaries."
- **Default shadcn buttons unchanged from a fresh init** — Figma usually has a distinct primary color. If the buttons look the same as every shadcn demo, you haven't matched the design.
- **Not testing on mobile** — easy to pass desktop, fail responsive. Use Chrome devtools' mobile preset and *actually* try to submit a request on it.
- **Toast on every event** — overuse fatigues. Toast for outcomes the user initiated; use the connection pill for ambient state.
- **Mixing icon libraries** — shadcn ships with Lucide. Stick with it. Don't pull in Heroicons or Phosphor on top.
- **Skipping the empty state** — fresh orgs see a blank page on first load. Looks broken. Build the empty state.
