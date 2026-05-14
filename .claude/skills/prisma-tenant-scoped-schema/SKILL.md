---
name: prisma-tenant-scoped-schema
description: Use this skill any time you're working with the database — designing the Prisma schema, writing migrations, querying `Request` data, writing the seed file, or reviewing a query for tenant isolation. Every read or write that touches `Request` (or any future tenant-scoped table) must be scoped by `orgId`, and this skill is where the patterns and helpers for that live. Load it whenever you see `prisma.something.findMany`, `prisma.something.create`, or anything in `prisma/`.
---

# Prisma Schema with Tenant Scoping

The single biggest way to fail this brief is to leak data between tenants. This skill is about making that hard to do by accident.

## The schema

```prisma
// prisma/schema.prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

enum RequestStatus {
  PENDING
  IN_PROGRESS
  BLOCKED
  DONE
  CANCELLED
}

enum RequestCategory {
  BUG
  FEATURE
  QUESTION
  OTHER
}

model Request {
  id              String           @id @default(cuid())

  // Tenant scope — REQUIRED on every row
  orgId           String           // Clerk organization ID
  submittedById   String           // Clerk user ID

  // Payload
  title           String
  description     String           @db.Text
  category        RequestCategory
  status          RequestStatus    @default(PENDING)

  // Linear linkage
  linearIssueId   String?          @unique
  linearIdentifier String?         // e.g. "ENG-42" — for display

  // Timestamps
  createdAt       DateTime         @default(now())
  updatedAt       DateTime         @updatedAt

  // Audit log of status changes (small, denormalized)
  statusEvents    StatusEvent[]

  @@index([orgId, createdAt])
  @@index([orgId, status])
  @@index([linearIssueId])
}

model StatusEvent {
  id          String         @id @default(cuid())
  requestId   String
  request     Request        @relation(fields: [requestId], references: [id], onDelete: Cascade)

  fromStatus  RequestStatus?
  toStatus    RequestStatus
  source      String         // "linear-webhook" | "manual" | "system"
  actorUserId String?        // Clerk user ID for manual changes
  createdAt   DateTime       @default(now())

  @@index([requestId, createdAt])
}
```

Notes:
- We do **not** model `Organization` or `User` tables. Clerk owns those. We just store IDs as strings.
- `linearIssueId` is unique because each Linear issue is tied to exactly one of our requests.
- `linearIdentifier` (the human "ENG-42" form) is stored separately for display. Don't try to derive it from the issue ID.
- `@@index([orgId, createdAt])` is the primary access pattern (org's request list, newest first). Without this index, list pages get slow once each org has more than a few hundred requests.
- `StatusEvent` is the audit log. Every status change appends one. Helps for debugging and for the "show history" view (nice-to-have).

## First migration

```bash
pnpm prisma migrate dev --name init
```

This creates `prisma/migrations/<timestamp>_init/migration.sql`. Commit it.

For deploys (CI, Docker), use `prisma migrate deploy` — it applies migrations without prompting.

## The Prisma client singleton

```ts
// src/lib/db.ts
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
```

The singleton pattern matters in dev: Next.js hot reload otherwise creates a new `PrismaClient` per reload and exhausts the connection pool.

## Tenant-scoped query helpers

All `Request` access goes through `src/lib/tenant.ts`. Direct `prisma.request.*` calls outside this file are a code smell — call them out in code review.

```ts
// src/lib/tenant.ts
import { prisma } from "./db";
import { Prisma, RequestStatus } from "@prisma/client";

/** All reads return only this org's requests. */
export const tenantRequests = (orgId: string) => ({
  list: (args?: { status?: RequestStatus; take?: number; skip?: number }) =>
    prisma.request.findMany({
      where: { orgId, ...(args?.status ? { status: args.status } : {}) },
      orderBy: { createdAt: "desc" },
      take: args?.take ?? 50,
      skip: args?.skip ?? 0,
      include: { statusEvents: { orderBy: { createdAt: "desc" }, take: 5 } },
    }),

  byId: (id: string) =>
    prisma.request.findFirst({
      where: { id, orgId }, // composite — id alone is insufficient
      include: { statusEvents: { orderBy: { createdAt: "desc" } } },
    }),

  create: (data: Omit<Prisma.RequestUncheckedCreateInput, "orgId">) =>
    prisma.request.create({ data: { ...data, orgId } }),

  updateStatus: async (
    id: string,
    toStatus: RequestStatus,
    source: "manual" | "linear-webhook",
    actorUserId?: string,
  ) => {
    // Single transaction: update + audit log
    return prisma.$transaction(async (tx) => {
      const current = await tx.request.findFirst({ where: { id, orgId } });
      if (!current) throw new Error("Request not found in this org");
      if (current.status === toStatus) return current; // idempotent

      const updated = await tx.request.update({
        where: { id },
        data: { status: toStatus },
      });
      await tx.statusEvent.create({
        data: {
          requestId: id,
          fromStatus: current.status,
          toStatus,
          source,
          actorUserId,
        },
      });
      return updated;
    });
  },
});
```

Pattern in usage:

```ts
// In a server component or action:
const { orgId } = await requireOrg();
const requests = await tenantRequests(orgId).list();
```

You **cannot** call `tenantRequests(...)` without an `orgId`. There's no default. That's the point.

## The super-admin "no scope" path

Super-admin reads must look different in code so they're obvious:

```ts
// src/lib/admin.ts — only super-admin code paths use this file
import { prisma } from "./db";
import { Prisma } from "@prisma/client";

/** Cross-tenant. ONLY callable from code that has already gone through requireSuperAdmin(). */
export const allTenantsRequests = {
  list: (args?: {
    orgId?: string;            // optional filter, NOT a scope
    take?: number;
    skip?: number;
  }) =>
    prisma.request.findMany({
      where: args?.orgId ? { orgId: args.orgId } : undefined,
      orderBy: { createdAt: "desc" },
      take: args?.take ?? 100,
      skip: args?.skip ?? 0,
      include: { statusEvents: { orderBy: { createdAt: "desc" }, take: 5 } },
    }),

  byId: (id: string) => prisma.request.findUnique({ where: { id } }),
};
```

Two separate files, two separate helper objects. If you see `allTenantsRequests` being imported into a non-admin route, that's a bug.

## Lookups by Linear issue (webhook path)

Webhooks don't have a session, so they can't go through `tenantRequests(orgId)`. Instead, look up by `linearIssueId` (which is unique), read the resulting row's `orgId`, and use that to scope the Pusher broadcast.

```ts
// in webhook handler — see linear-webhook-handler skill for full code
const request = await prisma.request.findUnique({
  where: { linearIssueId },
});
if (!request) {
  // Webhook for an issue we don't track. Return 200 so Linear doesn't retry.
  return new Response(null, { status: 200 });
}

await tenantRequests(request.orgId).updateStatus(
  request.id,
  mapLinearStateToStatus(payload),
  "linear-webhook",
);

await pusherServer.trigger(
  `private-org-${request.orgId}`,
  "request:status",
  { id: request.id, status: ... },
);
```

This is the one path where reading a row first is correct, because the webhook itself is the trust boundary (verified by signature) and we use it to *learn* which tenant the event belongs to.

## Seed file

```ts
// prisma/seed.ts
import { PrismaClient, RequestStatus, RequestCategory } from "@prisma/client";
const prisma = new PrismaClient();

// Use the org IDs from your Clerk dashboard for the two test orgs.
// These IDs start with "org_" and are visible on each org's page.
const ACME_ORG_ID = process.env.SEED_ACME_ORG_ID ?? "org_REPLACE_ACME";
const GLOBEX_ORG_ID = process.env.SEED_GLOBEX_ORG_ID ?? "org_REPLACE_GLOBEX";
const ACME_USER_ID = process.env.SEED_ACME_USER_ID ?? "user_REPLACE_ACME";
const GLOBEX_USER_ID = process.env.SEED_GLOBEX_USER_ID ?? "user_REPLACE_GLOBEX";

async function main() {
  await prisma.request.deleteMany({});

  await prisma.request.createMany({
    data: [
      {
        orgId: ACME_ORG_ID,
        submittedById: ACME_USER_ID,
        title: "Acme: onboarding flow audit",
        description: "Walk through new tenant onboarding and flag friction.",
        category: RequestCategory.QUESTION,
        status: RequestStatus.PENDING,
      },
      {
        orgId: ACME_ORG_ID,
        submittedById: ACME_USER_ID,
        title: "Acme: billing page bug",
        description: "Invoice download returns 500 for annual plans.",
        category: RequestCategory.BUG,
        status: RequestStatus.IN_PROGRESS,
      },
      {
        orgId: GLOBEX_ORG_ID,
        submittedById: GLOBEX_USER_ID,
        title: "Globex: SSO with Okta",
        description: "We need SAML SSO; Okta provided metadata.",
        category: RequestCategory.FEATURE,
        status: RequestStatus.PENDING,
      },
    ],
  });

  console.log("✓ seed complete");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
```

In `package.json`:

```json
{
  "prisma": { "seed": "tsx prisma/seed.ts" }
}
```

Run with: `pnpm prisma db seed`.

## The Linear-status mapping

Linear has its own workflow states (Backlog, Todo, In Progress, In Review, Done, Cancelled). They're per-team and named by the team's settings. Two concepts to map:

- Linear `state.type` — a fixed enum: `triage | backlog | unstarted | started | completed | cancelled`. **Use this**, not `state.name`.
- Our `RequestStatus` — `PENDING | IN_PROGRESS | BLOCKED | DONE | CANCELLED`.

```ts
// src/lib/linear-status.ts
import { RequestStatus } from "@prisma/client";

export function mapLinearStateToStatus(stateType: string): RequestStatus {
  switch (stateType) {
    case "triage":
    case "backlog":
    case "unstarted":
      return RequestStatus.PENDING;
    case "started":
      return RequestStatus.IN_PROGRESS;
    case "completed":
      return RequestStatus.DONE;
    case "cancelled":
      return RequestStatus.CANCELLED;
    default:
      return RequestStatus.PENDING;
  }
}
```

`BLOCKED` doesn't have a 1:1 in Linear (no built-in blocked state) — leave it for manual updates only.

## Migrations as the project grows

For this brief one migration is enough. If you need to evolve:

```bash
# Edit schema.prisma, then:
pnpm prisma migrate dev --name add_priority_field
```

For Vercel deploys, the build command should run migrations:

```json
// package.json
{
  "scripts": {
    "build": "prisma migrate deploy && next build"
  }
}
```

For the Docker setup the same applies (see `docker-compose-local-dev`).

## Common mistakes

- **`prisma.request.findMany({ where: { id } })` without `orgId`** — returns matches across tenants. Use `tenantRequests(orgId).byId(id)`.
- **Trusting `formData.get("orgId")`** — never. `orgId` always comes from `auth()` via `requireOrg()`.
- **Forgetting the `[orgId, createdAt]` index** — list page becomes O(n) over the entire table as it grows.
- **Modeling `Organization` and `User` tables that mirror Clerk** — extra sync logic, drift, no benefit. Just store the Clerk IDs.
- **Updating status without a `StatusEvent`** — auditability is part of "should feel like something a real startup would ship." Use `tenantRequests().updateStatus()`, never raw `prisma.request.update`.
- **Running `prisma migrate dev` in CI/Docker** — that's the interactive command. Use `prisma migrate deploy` in non-interactive contexts. Different command, different semantics.
- **Connection pool exhaustion in dev** — caused by skipping the `globalForPrisma` singleton pattern. Symptom: "Too many database connections" after a few hot reloads.
