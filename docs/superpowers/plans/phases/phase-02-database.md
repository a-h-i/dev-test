# Phase 2: Database Schema & Prisma Setup

> **Status:** - [ ] Complete

**Goal:** Define the Prisma schema, run the first migration, create the tenant-scoped query helper (`tenant.ts`), write the seed file, and confirm the database is reachable.

**Prerequisite:** Phase 1 complete. `DATABASE_URL` populated in `.env.local` (local Postgres running).

---

## Files Created / Modified

| Action | Path |
|---|---|
| Create | `prisma/schema.prisma` |
| Create | `prisma/seed.ts` |
| Create | `prisma/migrations/<timestamp>_init/` (auto-generated) |
| Create | `src/lib/db.ts` |
| Create | `src/lib/tenant.ts` |
| Create | `src/lib/admin.ts` |
| Create | `src/lib/linear-status.ts` |
| Create | `src/lib/org-linear-config.ts` |
| Modify | `package.json` — add seed script |

---

## Steps

- [ ] **1. Initialise Prisma**
  ```bash
  pnpm prisma init --datasource-provider postgresql
  ```
  This creates `prisma/schema.prisma` and adds `DATABASE_URL` to `.env` (we use `.env.local` instead — delete the generated `.env` if created).

- [ ] **2. Write `prisma/schema.prisma`**
  ```prisma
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
    id               String          @id @default(cuid())
    orgId            String
    submittedById    String
    title            String
    description      String          @db.Text
    category         RequestCategory
    status           RequestStatus   @default(PENDING)
    linearIssueId    String?         @unique
    linearIdentifier String?
    createdAt        DateTime        @default(now())
    updatedAt        DateTime        @updatedAt
    statusEvents     StatusEvent[]

    @@index([orgId, createdAt])
    @@index([orgId, status])
    @@index([linearIssueId])
  }

  enum StatusEventSource {
    linear_webhook
    manual
    system
  }

  model StatusEvent {
    id          String            @id @default(cuid())
    requestId   String
    request     Request           @relation(fields: [requestId], references: [id], onDelete: Cascade)
    fromStatus  RequestStatus?
    toStatus    RequestStatus
    source      StatusEventSource
    actorUserId String?
    createdAt   DateTime          @default(now())

    @@index([requestId, createdAt])
  }

  model OrgLinearConfig {
    orgId               String   @id          // Clerk org ID — also the PK
    linearApiKey        String                // Stored in plain text for the brief; encrypt in production
    linearTeamId        String                // GraphQL UUID of the selected Linear team
    linearWebhookSecret String?               // Pasted in by org after creating webhook in Linear
    createdAt           DateTime @default(now())
    updatedAt           DateTime @updatedAt
  }
  ```

- [ ] **3. Run the first migration**
  ```bash
  pnpm prisma migrate dev --name init
  ```
  Expected output: `✔ Generated Prisma Client` and a new `prisma/migrations/` directory.

- [ ] **4. Generate the Prisma client**
  ```bash
  pnpm prisma generate
  ```

- [ ] **5. Write `src/lib/db.ts`** (singleton pattern — prevents connection pool exhaustion on hot reload)
  ```ts
  import { PrismaClient } from "@prisma/client";

  const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

  export const prisma =
    globalForPrisma.prisma ??
    new PrismaClient({
      log: process.env.NODE_ENV === "development"
        ? ["query", "error", "warn"]
        : ["error"],
    });

  if (process.env.NODE_ENV !== "production") {
    globalForPrisma.prisma = prisma;
  }
  ```

- [ ] **6. Write `src/lib/tenant.ts`** (all tenant-scoped DB operations live here — never call `prisma.request.*` directly outside this file)
  ```ts
  import { prisma } from "./db";
  import { Prisma, RequestStatus, StatusEventSource } from "@prisma/client";

  export const tenantRequests = (orgId: string) => ({
    list: (args?: { status?: RequestStatus; take?: number; skip?: number }) =>
      prisma.request.findMany({
        where: {
          orgId,
          ...(args?.status ? { status: args.status } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: args?.take ?? 50,
        skip: args?.skip ?? 0,
        include: {
          statusEvents: { orderBy: { createdAt: "desc" }, take: 5 },
        },
      }),

    byId: (id: string) =>
      prisma.request.findFirst({
        where: { id, orgId },
        include: { statusEvents: { orderBy: { createdAt: "desc" } } },
      }),

    create: (data: Omit<Prisma.RequestUncheckedCreateInput, "orgId">) =>
      prisma.request.create({ data: { ...data, orgId } }),

    updateLinearLinkage: (id: string, meta: { id: string; identifier: string }) =>
      prisma.request.update({
        where: { id },
        data: { linearIssueId: meta.id, linearIdentifier: meta.identifier },
      }),

    updateStatus: async (
      id: string,
      toStatus: RequestStatus,
      source: StatusEventSource,
      actorUserId?: string,
    ) => {
      return prisma.$transaction(async (tx) => {
        const current = await tx.request.findFirst({ where: { id, orgId } });
        if (!current) throw new Error("Request not found in this org");
        if (current.status === toStatus) return current;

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

- [ ] **7. Write `src/lib/admin.ts`** (cross-tenant reads — only callable from super-admin paths)
  ```ts
  import { prisma } from "./db";
  import { StatusEventSource } from "@prisma/client";

  export const allTenantsRequests = {
    list: (args?: { orgId?: string; take?: number; skip?: number }) =>
      prisma.request.findMany({
        where: args?.orgId ? { orgId: args.orgId } : undefined,
        orderBy: { createdAt: "desc" },
        take: args?.take ?? 100,
        skip: args?.skip ?? 0,
        include: { statusEvents: { orderBy: { createdAt: "desc" }, take: 5 } },
      }),

    byId: (id: string) =>
      prisma.request.findUnique({
        where: { id },
        include: { statusEvents: { orderBy: { createdAt: "desc" } } },
      }),

    updateStatus: async (
      id: string,
      toStatus: import("@prisma/client").RequestStatus,
      actorUserId: string,
    ) => {
      return prisma.$transaction(async (tx) => {
        const current = await tx.request.findUnique({ where: { id } });
        if (!current) throw new Error("Request not found");
        if (current.status === toStatus) return current;

        const updated = await tx.request.update({
          where: { id },
          data: { status: toStatus },
        });
        await tx.statusEvent.create({
          data: {
            requestId: id,
            fromStatus: current.status,
            toStatus,
            source: StatusEventSource.manual,
            actorUserId,
          },
        });
        return updated;
      });
    },
  };
  ```

- [ ] **8. Write `src/lib/linear-status.ts`**
  ```ts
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

- [ ] **9. Write `src/lib/org-linear-config.ts`** (helpers for reading/writing per-org Linear config)
  ```ts
  import { prisma } from "./db";

  export type OrgLinearConfig = {
    orgId:               string;
    linearApiKey:        string;
    linearTeamId:        string;
    linearWebhookSecret: string | null;
  };

  export async function getOrgLinearConfig(
    orgId: string,
  ): Promise<OrgLinearConfig | null> {
    return prisma.orgLinearConfig.findUnique({ where: { orgId } });
  }

  /** Upsert API key + team. Both are required together. */
  export async function saveOrgLinearApiConfig(
    orgId: string,
    data: { linearApiKey: string; linearTeamId: string },
  ) {
    return prisma.orgLinearConfig.upsert({
      where:  { orgId },
      create: { orgId, ...data },
      update: data,
    });
  }

  /** Update only the webhook secret — config row must already exist. */
  export async function saveOrgLinearWebhookSecret(
    orgId:               string,
    linearWebhookSecret: string,
  ) {
    return prisma.orgLinearConfig.update({
      where: { orgId },
      data:  { linearWebhookSecret },
    });
  }
  ```

- [ ] **10. Write `prisma/seed.ts`**
  ```ts
  import { PrismaClient, RequestStatus, RequestCategory } from "@prisma/client";
  const prisma = new PrismaClient();

  function requireEnv(key: string): string {
    const value = process.env[key];
    if (!value) throw new Error(`Missing required env var: ${key}`);
    return value;
  }

  const ACME_ORG_ID    = requireEnv("SEED_ACME_ORG_ID");
  const GLOBEX_ORG_ID  = requireEnv("SEED_GLOBEX_ORG_ID");
  const ACME_USER_ID   = requireEnv("SEED_ACME_USER_ID");
  const GLOBEX_USER_ID = requireEnv("SEED_GLOBEX_USER_ID");

  async function main() {
    await prisma.request.deleteMany({});
    await prisma.request.createMany({
      data: [
        {
          orgId: ACME_ORG_ID,
          submittedById: ACME_USER_ID,
          title: "Onboarding flow audit",
          description: "Walk through new tenant onboarding and flag friction.",
          category: RequestCategory.QUESTION,
          status: RequestStatus.PENDING,
        },
        {
          orgId: ACME_ORG_ID,
          submittedById: ACME_USER_ID,
          title: "Billing page 500 on annual plans",
          description: "Invoice download returns 500 for annual plan users.",
          category: RequestCategory.BUG,
          status: RequestStatus.IN_PROGRESS,
        },
        {
          orgId: GLOBEX_ORG_ID,
          submittedById: GLOBEX_USER_ID,
          title: "SSO with Okta",
          description: "We need SAML SSO. Okta metadata attached.",
          category: RequestCategory.FEATURE,
          status: RequestStatus.PENDING,
        },
      ],
    });
    console.log("✓ seed complete");
  }

  main()
    .catch((e) => { console.error(e); process.exit(1); })
    .finally(() => prisma.$disconnect());
  ```

- [ ] **11. Add seed script to `package.json`**
  Add the `"prisma"` key alongside `"scripts"`:
  ```json
  {
    "prisma": {
      "seed": "tsx prisma/seed.ts"
    }
  }
  ```

- [ ] **12. Run the seed**
  ```bash
  pnpm prisma db seed
  ```
  Expected: `✓ seed complete`

- [ ] **13. Inspect the DB to confirm rows exist**
  ```bash
  pnpm prisma studio
  ```
  Open `http://localhost:5555`, verify 3 rows in `Request` table (2 Acme, 1 Globex).
  Close Prisma Studio (`Ctrl+C`).

- [ ] **14. Update `package.json` build script for production migrations**
  ```json
  {
    "scripts": {
      "build": "prisma generate && prisma migrate deploy && next build"
    }
  }
  ```

- [ ] **15. Commit**
  ```bash
  git add prisma/ src/lib/db.ts src/lib/tenant.ts src/lib/admin.ts \
          src/lib/linear-status.ts src/lib/org-linear-config.ts package.json
  git commit -m "feat: Prisma schema, migrations, tenant-scoped query helpers, per-org Linear config"
  ```

---

## Playwright note
No E2E tests yet. The DB is the foundation for later tenant-isolation tests.

---

- [ ] **Phase 2 complete** ✓