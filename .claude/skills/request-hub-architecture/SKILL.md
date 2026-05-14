---
name: request-hub-architecture
description: The orientation skill for the Ladd & Co. Request Hub build. Read this FIRST whenever you start a new task, are unsure where a piece of code belongs, need to understand how a request flows end-to-end, or are deciding which other skill to load next. Covers project layout, the request lifecycle (submit → Linear → webhook → Pusher → UI), tenant isolation invariants, environment variables, and an index of every other skill in this set.
---

# Request Hub Architecture

This is the meta-skill. Every other skill assumes you've read this one. If a question is "where does this go" or "what should I do first," answer it here.

## What we're building

A multi-tenant Request Hub. Companies submit work requests through their tenant; an internal ops team manages them through an admin view. Each submission auto-creates a Linear issue. Linear status changes flow back through a webhook and push to the user's browser in real time without a refresh.

## The stack we're using

- **Next.js 16** (App Router, Turbopack default, `proxy.ts` not `middleware.ts`)
- **TypeScript**, strict mode
- **PostgreSQL** + **Prisma**
- **Clerk** with organizations enabled
- **Linear** API + webhooks
- **Pusher** Channels (private channels per org)
- **Tailwind v4** + **shadcn/ui**
- **pnpm** as the package manager
- **Playwright** for E2E (bonus)
- **Docker** + **docker-compose** for local dev (bonus)
- **Vercel** for deploy

If a search result or example uses `middleware.ts`, an `unstable_` cache prefix, or sync `params` access — that's pre-Next.js-16 advice. Use the Next.js 16 conventions in `nextjs16-app-conventions`.

## Project layout

```
.
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
├── src/
│   ├── app/
│   │   ├── layout.tsx                  # Root layout, ClerkProvider, fonts
│   │   ├── page.tsx                    # Landing / sign-in redirect
│   │   ├── (app)/                      # Authenticated tenant routes
│   │   │   ├── layout.tsx              # Org guard, nav shell
│   │   │   ├── requests/
│   │   │   │   ├── page.tsx            # Tenant request list + NewRequestSheet trigger
│   │   │   │   ├── loading.tsx         # Skeleton loading state
│   │   │   │   └── error.tsx           # Error boundary
│   │   ├── (admin)/                    # Super-admin only
│   │   │   ├── layout.tsx              # super_admin guard
│   │   │   └── admin/
│   │   │       ├── page.tsx            # Cross-tenant list, filter, impersonate
│   │   │       └── loading.tsx
│   │   ├── api/
│   │   │   ├── pusher/auth/route.ts    # Channel auth
│   │   │   └── webhooks/linear/route.ts# Linear → us
│   │   └── globals.css                 # Tailwind v4 + shadcn tokens
│   ├── components/
│   │   ├── ui/                         # shadcn primitives (auto-generated)
│   │   ├── layout/
│   │   │   ├── app-shell.tsx           # Dark top-nav, org switcher (matches Figma)
│   │   │   ├── admin-shell.tsx         # Admin layout wrapper
│   │   │   └── impersonation-banner.tsx# Amber banner shown when impersonating
│   │   ├── requests/
│   │   │   ├── request-card.tsx        # Single card in the grid
│   │   │   ├── request-grid.tsx        # Card grid + status tab filters
│   │   │   ├── request-list-realtime.tsx # Client wrapper that subscribes to Pusher
│   │   │   ├── new-request-sheet.tsx   # Slide-in Sheet with multi-step form (Figma)
│   │   │   ├── status-badge.tsx        # Status pill — one component used everywhere
│   │   │   └── empty-state.tsx         # "No requests found" illustration
│   │   └── realtime/
│   │       ├── use-org-channel.ts      # Pusher subscription hook
│   │       ├── use-admin-channels.ts   # Multi-org subscription for admin
│   │       └── connection-pill.tsx     # Live / Reconnecting / Offline pill
│   ├── lib/
│   │   ├── auth.ts                     # requireUser, requireOrg, requireSuperAdmin, isSuperAdmin
│   │   ├── db.ts                       # Prisma client singleton
│   │   ├── linear.ts                   # Linear SDK client + createLinearIssue
│   │   ├── linear-status.ts            # mapLinearStateToStatus
│   │   ├── pusher-server.ts            # Server-side Pusher (lazy init via Proxy)
│   │   ├── pusher-client.ts            # Browser-side Pusher singleton
│   │   ├── tenant.ts                   # tenantRequests(orgId) — all tenant-scoped DB ops
│   │   ├── admin.ts                    # allTenantsRequests — super-admin cross-tenant ops
│   │   └── impersonation.ts            # HTTP-only cookie for "view as org"
│   ├── server/
│   │   └── actions/
│   │       ├── requests.ts             # submitRequest, updateRequestStatus
│   │       └── impersonation.ts        # startImpersonation, stopImpersonation
│   └── proxy.ts                        # Next.js 16 — was middleware.ts
├── tests/
│   └── e2e/                            # Playwright
├── docker/
│   ├── Dockerfile
│   └── docker-compose.yml
├── .env.example
├── components.json                     # shadcn config
├── next.config.ts
└── package.json
```

Three things to notice:
- **Route groups** `(app)` and `(admin)` don't appear in URLs. They exist so each group has its own `layout.tsx` doing different auth checks.
- **Webhooks live under `/api/webhooks/linear`**. Pusher's auth endpoint lives under `/api/pusher/auth`. These are the only two `/api` routes; everything else uses server actions.
- **New request form is a Sheet** (slide-in panel) opened from the `/requests` page, not a separate `/requests/new` route. The Figma shows a multi-step Sheet: Step 1 picks a category; Step 2 fills title + description. This avoids a full-page navigation for a quick form.

## The request lifecycle (memorize this)

```
[ User on /requests/new ]
        │
        │ form submit → server action submitRequest()
        ▼
1. Server action validates input with Zod
2. requireOrg() asserts user is in an org and gets { userId, orgId }
3. prisma.request.create({ orgId, userId, status: "PENDING", ... })
4. linear.createIssue(...) → returns { id, identifier }
5. prisma.request.update({ linearIssueId, linearIdentifier })
6. pusher.trigger(`private-org-${orgId}`, "request:created", payload)
7. revalidatePath("/requests") + return { ok: true, id }
        │
        │ client redirects to /requests
        ▼
[ User sees their new request, status PENDING ]

…later, in Linear, someone changes the issue's state…

[ Linear webhook → POST /api/webhooks/linear ]
        │
1. Read raw body (must NOT be parsed before signature check)
2. LinearWebhookClient.verify(rawBody, signatureHeader)
3. Reject if timestamp older than 60s (replay window)
4. Parse the Issue update payload
5. Look up Request by linearIssueId → get its orgId
6. Map Linear state → our Status enum
7. prisma.request.update({ status })
8. pusher.trigger(`private-org-${orgId}`, "request:status", { id, status })
9. Respond 200
        │
        ▼
[ Browser subscribed to private-org-{orgId} receives event ]
        │
        ▼
[ Row updates in place; toast shown; no reload ]
```

Every other skill is implementing one box in this diagram.

## Tenant isolation — the invariant

**Every database read or write that touches `Request` must be scoped by `orgId`.** This is the single biggest way this brief can be failed. The grader will switch between two test orgs and verify that org A cannot see org B's requests.

Three rules to enforce this in practice:

1. **Never trust input for `orgId`.** Always read `orgId` from `auth()` (Clerk session), never from the request body, query string, or form data.
2. **Use the `requireOrg()` helper** in `src/lib/auth.ts` for every server action and route handler that handles tenant data. It throws if the user has no active org.
3. **Super-admin is the one exception** — and it goes through `requireSuperAdmin()`, which does NOT scope by org. Super-admin reads must be explicit and obvious in code review.

The `prisma-tenant-scoped-schema` skill has the helper code and the patterns for both the regular case and the super-admin case.

## Roles

Decided model:

| Role | Source of truth | Can do |
|---|---|---|
| `org:member` | Clerk org role | Submit requests, see their org's requests |
| `org:admin` | Clerk org role | Everything `member` can, plus manual status updates inside their org |
| `super_admin` | `publicMetadata.super_admin === true` on the Clerk User | Cross-tenant view, impersonation, manual status updates anywhere |

`super_admin` is **not** a Clerk org role. It's a flag on the user object that exists outside any org context. This is intentional: super-admin needs to operate without an active org. The `clerk-multi-tenant-orgs` skill explains how to set this up and how `requireSuperAdmin()` works.

## Environment variables

The full set the app needs. `.env.example` should have all of these with placeholder values; `README` should explain how to get each one.

```bash
# Database
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/requesthub"

# Clerk
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
CLERK_SECRET_KEY=
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up



# Pusher
PUSHER_APP_ID=
PUSHER_KEY=
PUSHER_SECRET=
PUSHER_CLUSTER=eu
NEXT_PUBLIC_PUSHER_KEY=          # same as PUSHER_KEY
NEXT_PUBLIC_PUSHER_CLUSTER=eu    # same as PUSHER_CLUSTER

# App
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

Linear API keys and webhooks URLs are per tenant and should be configured from the UI

Two `NEXT_PUBLIC_PUSHER_*` vars duplicate non-public ones because Pusher's browser client needs them and Next.js only exposes `NEXT_PUBLIC_`-prefixed vars to the client.

## Order to build in

If you're starting from a blank `create-next-app`, build in this order. Each step is independently testable.

1. **Bootstrap** — `pnpm create next-app`, then shadcn init, Tailwind v4, Prisma init. (`shadcn-ui-figma-match`, `nextjs16-app-conventions`)
2. **DB schema** — `prisma/schema.prisma`, first migration, seed two orgs. (`prisma-tenant-scoped-schema`)
3. **Auth** — Clerk + `proxy.ts` + org switcher + role helpers + super-admin flag. (`clerk-multi-tenant-orgs`)
4. **Submission flow** — Form, Zod schema, server action, DB write. No Linear yet, status hardcoded `PENDING`. (`prisma-tenant-scoped-schema` + `nextjs16-app-conventions`)
5. **Linear create** — Wire `linear.createIssue` into the server action. Persist `linearIssueId`. (`linear-api-create-issue`)
6. **Linear webhook** — Receive status changes, verify signature, update DB. No realtime yet. (`linear-webhook-handler`)
7. **Pusher** — Server-side trigger from webhook + server action; client subscribes; UI updates. (`pusher-realtime-channels`)
8. **Admin dashboard** — Cross-tenant list, filter, manual status, impersonation. (`clerk-multi-tenant-orgs` for impersonation)
9. **Polish** — Loading states, error boundaries, mobile responsive pass. (`shadcn-ui-figma-match`)
10. **Bonus** — Playwright (`playwright-e2e-tests`), Docker (`docker-compose-local-dev`).

Steps 4–7 are where the integration risk lives. The grader will be checking each transition: form actually creates a Linear issue, status change in Linear actually flows to the browser without a reload.

## Skill index

| Skill | When to load |
|---|---|
| `nextjs16-app-conventions` | Starting any route file, server action, or `proxy.ts`. Anytime an example online looks pre-v16. |
| `clerk-multi-tenant-orgs` | Auth, org switcher, role gates, super-admin flag, impersonation. |
| `prisma-tenant-scoped-schema` | Schema design, migrations, seed, every query that touches `Request`. |
| `linear-api-create-issue` | The `linear.createIssue` call in the submit server action. |
| `linear-webhook-handler` | The `/api/webhooks/linear` route handler. |
| `pusher-realtime-channels` | Server-side trigger, `/api/pusher/auth` endpoint, client subscription, reconnection UI. |
| `shadcn-ui-figma-match` | Anything visual: form, list, table, dialogs, status badges, mobile responsiveness. |
| `playwright-e2e-tests` | Bonus — E2E tests, especially the tenant isolation test. |
| `docker-compose-local-dev` | Bonus — local Postgres + app via `docker compose up`. |

## Common mistakes the grader will look for

These are the ones the brief itself essentially announces:

- **Tenant leak** — using a request-supplied `orgId` instead of the session one, or forgetting `where: { orgId }` on a `findMany`. The grader will switch orgs and check.
- **Webhook security** — accepting Linear webhook payloads without verifying the signature, or verifying against a re-stringified body instead of the raw body.
- **Realtime gaps** — using a public Pusher channel (anyone can subscribe and read other orgs' events) instead of a private per-org channel with auth.
- **Async params** — Next.js 16 made `params` and `searchParams` async. Reading `params.id` directly without awaiting will throw.
- **Pre-flight reload** — relying on `revalidatePath` only and not actually wiring Pusher; the page updates after a manual reload, which fails the "no page reloads" criterion.
- **Loose UI** — generic shadcn defaults that don't match the Figma. The brief calls this out specifically.

When in doubt, read the relevant skill's "Common mistakes" section before shipping that piece.

## Tradeoffs the Loom should mention

When you record the 3–5 minute Loom, the brief asks for "scaling decisions" and "tradeoffs and shortcuts." A few honest ones to surface:

- **Pusher vs WebSockets** — Pusher is faster to ship and handles reconnection, presence, and auth out of the box. At scale you'd want either Ably (better fan-out) or a self-hosted ws server behind a sticky-session load balancer. Mention it.
- **Webhook idempotency** — current implementation is "last write wins" on status. Real production would need a per-event ledger to handle out-of-order webhooks.
- **Super-admin via metadata** — works for this brief; in production you'd back it with a real RBAC table and audit log.
- **Tenant scoping by convention** — every query is responsible for its own `where: { orgId }`. Postgres Row Level Security would enforce this at the DB level and is what you'd reach for as the team grew.

These show you're senior; you saw the shortcuts and named them.
