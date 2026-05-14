---
name: nextjs16-app-conventions
description: Use this skill whenever you're writing or modifying any Next.js file in this project — `app/` routes, layouts, server actions, route handlers, the auth/proxy file, or `next.config.ts`. Covers the Next.js 16 conventions that differ from earlier versions: `proxy.ts` instead of `middleware.ts`, async `params`/`searchParams`, Turbopack defaults, server actions vs route handlers, and the project's specific routing structure. Always consult this before copy-pasting any Next.js example from the web — most online examples are pre-v16 and need translation.
---

# Next.js 16 App Conventions

Next.js 16 ships breaking changes that almost every online example misses. Read this before writing any route file.

## What changed in Next.js 16 vs 15

| Pre-v16 (most blog posts) | v16 (what we use) |
|---|---|
| `middleware.ts` at root | `proxy.ts` at root |
| `params: { id: string }` (sync) | `params: Promise<{ id: string }>` (async, must await) |
| `searchParams: { q: string }` | `searchParams: Promise<{ q: string }>` |
| Webpack default | Turbopack default |
| `unstable_cacheTag`, `unstable_cacheLife` | `cacheTag`, `cacheLife` (stable) |
| `experimental.ppr` flag | Cache Components / removed |
| Edge runtime in middleware | `proxy.ts` runs on Node, not edge |

If a code sample uses `middleware.ts` or accesses `params.id` directly, you're looking at v15-or-older advice. Translate before pasting.

## Project-specific routing

```
src/app/
├── layout.tsx              # Root: ClerkProvider, fonts, globals.css
├── page.tsx                # /  →  redirect to /requests if signed in
├── sign-in/[[...sign-in]]/page.tsx
├── sign-up/[[...sign-up]]/page.tsx
├── (app)/
│   ├── layout.tsx          # Asserts user has active org; nav shell
│   ├── requests/
│   │   ├── page.tsx        # /requests
│   │   ├── loading.tsx
│   │   ├── error.tsx
│   │   └── new/page.tsx    # /requests/new
├── (admin)/
│   ├── layout.tsx          # Asserts super_admin
│   └── admin/
│       ├── page.tsx        # /admin
│       ├── loading.tsx
│       └── requests/[id]/page.tsx
├── api/
│   ├── pusher/auth/route.ts
│   └── webhooks/linear/route.ts
└── globals.css
```

Route groups `(app)` and `(admin)` exist so each group's `layout.tsx` does its own auth check. The grouping name is **not** in the URL — `/admin` is the URL, not `/(admin)/admin`.

## proxy.ts (Next.js 16's "middleware")

File is `src/proxy.ts`. Default export and named function are both `proxy` (not `middleware`). Edge runtime is **not** supported here in v16; runtime is Node only.

```ts
// src/proxy.ts
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const isPublicRoute = createRouteMatcher([
  "/",
  "/sign-in(.*)",
  "/sign-up(.*)",
  "/api/webhooks/(.*)",  // Linear webhook is public; signature is the auth
]);

export default clerkMiddleware(async (auth, req) => {
  if (!isPublicRoute(req)) {
    await auth.protect();
  }
});

export const config = {
  matcher: [
    // Skip Next.js internals and static files unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
    // Always run for Clerk's frontend API routes
    "/__clerk/(.*)",
  ],
};
```

Notes:
- The Clerk function is still called `clerkMiddleware`; only the file rename changed. Clerk handles both v15 and v16 from the same export.
- The Linear webhook is in `isPublicRoute` because it's authenticated by HMAC signature, not by Clerk session. If Clerk runs on it, requests from Linear's servers will be redirected to sign-in and the webhook will fail.

## Async params and searchParams

In v16 these are Promises. Always `await` them. TypeScript will yell if you don't.

```ts
// ✅ correct in v16
export default async function RequestPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ filter?: string }>;
}) {
  const { id } = await props.params;
  const { filter } = await props.searchParams;
  // ...
}

// ❌ pre-v16 — will crash in v16
export default function RequestPage({ params }: { params: { id: string } }) {
  const id = params.id; // TypeError
  // ...
}
```

Same rule applies to `cookies()`, `headers()`, and `draftMode()` — they were already async-or-becoming-async; treat them as `await cookies()`.

## Server actions vs route handlers

Default to **server actions** for anything originating from our own UI. Use **route handlers** only for:

- External callers (Linear webhook → `/api/webhooks/linear`)
- Pusher's auth endpoint (`/api/pusher/auth`) — Pusher's client SDK posts a form, not a server action
- Anything that needs to return non-HTML/non-JSON (file downloads, redirects with custom headers)

### Server action shape

```ts
// src/server/actions/requests.ts
"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireOrg } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { createLinearIssue } from "@/lib/linear";
import { pusherServer } from "@/lib/pusher-server";

const SubmitSchema = z.object({
  title: z.string().min(3).max(200),
  category: z.enum(["BUG", "FEATURE", "QUESTION", "OTHER"]),
  description: z.string().min(10).max(5000),
});

export type SubmitState =
  | { status: "idle" }
  | { status: "error"; message: string; fieldErrors?: Record<string, string[]> }
  | { status: "success"; id: string };

export async function submitRequest(
  _prev: SubmitState,
  formData: FormData,
): Promise<SubmitState> {
  const parsed = SubmitSchema.safeParse({
    title: formData.get("title"),
    category: formData.get("category"),
    description: formData.get("description"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the errors below.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const { userId, orgId } = await requireOrg();

  const request = await prisma.request.create({
    data: { ...parsed.data, orgId, submittedById: userId, status: "PENDING" },
  });

  // Linear + Pusher in linear-api-create-issue and pusher-realtime-channels skills
  // Keep this server action small and predictable.

  revalidatePath("/requests");
  return { status: "success", id: request.id };
}
```

Use this with `useActionState` (React 19) on the client:

```tsx
"use client";
import { useActionState } from "react";
import { submitRequest, type SubmitState } from "@/server/actions/requests";

const initial: SubmitState = { status: "idle" };

export function NewRequestForm() {
  const [state, formAction, pending] = useActionState(submitRequest, initial);
  // …render form, show state.fieldErrors, disable submit while pending…
}
```

### Route handler shape

```ts
// src/app/api/webhooks/linear/route.ts
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";          // Default but be explicit; Linear SDK uses node:crypto
export const dynamic = "force-dynamic";   // Never cache webhook responses

export async function POST(req: NextRequest) {
  // see linear-webhook-handler skill for full implementation
}
```

Key points:
- **Always `export const dynamic = "force-dynamic"`** on webhook and Pusher auth routes. They must run per-request, never be statically optimized.
- **Always `export const runtime = "nodejs"`** on routes using `node:crypto` (signature verification) or `process.env` heavily. `proxy.ts` is also Node-only in v16.

## Loading and error boundaries

Every route segment that fetches data should have `loading.tsx` and `error.tsx`.

```tsx
// src/app/(app)/requests/loading.tsx
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="space-y-3 p-6">
      {Array.from({ length: 5 }).map((_, i) => (
        <Skeleton key={i} className="h-16 w-full" />
      ))}
    </div>
  );
}
```

```tsx
// src/app/(app)/requests/error.tsx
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
    <div className="p-6 space-y-4">
      <h2 className="text-lg font-semibold">Something went wrong</h2>
      <p className="text-sm text-muted-foreground">{error.message}</p>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
```

`error.tsx` MUST be a client component (`"use client"`). The brief mentions error boundaries explicitly, so treat each major segment as needing its own.

## Caching with cacheTag / cacheLife

These are stable in v16 (no `unstable_` prefix). For our app the simplest correct approach is:

- Tenant-scoped data: don't cache. We pass `cache: "no-store"` semantics by reading inside server components that already use Clerk, which makes them dynamic.
- After mutations, call `revalidatePath` on whatever the user is about to look at.

Don't over-engineer caching for this brief — every page is org-scoped and changes constantly. Premature cache configuration is a footgun; correctness first.

## next.config.ts

Keep it minimal. Notable v16 things:

```ts
// next.config.ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Turbopack is default for `next dev` and `next build` — no flag needed.
  // We use Node-only proxy/runtime, so no edge config.

  // If you want React Compiler:
  // reactCompiler: true,  // (requires babel-plugin-react-compiler)

  // Don't enable PPR / Cache Components for this brief — adds risk.
};

export default nextConfig;
```

If you bring in webpack-only plugins, `next build` will fail loudly because it's Turbopack now. Either drop the plugin or pass `--webpack` to opt out. Default to keeping Turbopack.

## Form patterns

Submission form uses `<form action={formAction}>` directly (not `onSubmit`). This is server-actions-via-progressive-enhancement and works without JS.

```tsx
"use client";
import { useActionState } from "react";

export function NewRequestForm() {
  const [state, formAction, pending] = useActionState(submitRequest, { status: "idle" });
  return (
    <form action={formAction} className="space-y-4">
      <Input name="title" required />
      {state.status === "error" && state.fieldErrors?.title && (
        <p className="text-sm text-destructive">{state.fieldErrors.title[0]}</p>
      )}
      {/* ... */}
      <Button type="submit" disabled={pending}>
        {pending ? "Submitting…" : "Submit"}
      </Button>
    </form>
  );
}
```

## Common mistakes

- **`middleware.ts` instead of `proxy.ts`** — Clerk's docs already note this; agents sometimes still write `middleware.ts` from muscle memory. The matcher won't run and routes won't be protected. Symptom: "auth() was called but Clerk can't detect usage of clerkMiddleware()."
- **Reading `params.id` without awaiting** — TypeError at runtime in dev, hard to debug. Always `const { id } = await props.params;`.
- **Caching the webhook route** — the route handler must be `dynamic = "force-dynamic"`, otherwise Next.js may attempt to statically generate it and the webhook will silently fail.
- **Putting `/api/webhooks/linear` behind `clerkMiddleware`'s protect** — Linear's servers don't have a Clerk session. Add the path to `isPublicRoute`.
- **Using `onSubmit` for the request form** — works, but loses progressive enhancement and the `useActionState` flow. Use `<form action={formAction}>`.
- **Forgetting `runtime = "nodejs"` on webhook route** — defaults are usually node, but being explicit prevents confusion if someone later adds an edge config.
