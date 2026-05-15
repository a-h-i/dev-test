---
name: linear-api-create-issue
description: Use this skill when you need to create a Linear issue from the Request Hub — i.e., wiring `linear.createIssue(...)` into the submit server action, building the per-org Linear config helpers, or handling failures when Linear is unreachable. Each organisation stores its own Linear API key and team ID in the `OrgLinearConfig` table. There is no global LINEAR_API_KEY env var. If an org has no config, the Linear integration is silently skipped.
---

# Linear API: Create Issue (Per-Org Configuration)

Each organisation configures its own Linear API key and team via the `/settings` page. This key is stored in `OrgLinearConfig` in the database. There is **no global `LINEAR_API_KEY` env var** — every Linear SDK call reads the org's key from the DB.

If an org has no `OrgLinearConfig` row (or `linearApiKey` / `linearTeamId` are blank), `createLinearIssue` returns `null` and the server action skips Linear silently. The request still saves to our DB.

## Database model (see `prisma-tenant-scoped-schema`)

```prisma
model OrgLinearConfig {
  orgId               String   @id          // Clerk org ID — also the PK
  linearApiKey        String                // Stored in plain text for the brief; encrypt in production
  linearTeamId        String                // GraphQL UUID of the selected Linear team
  linearWebhookSecret String?               // Pasted in by org after creating webhook in Linear
  createdAt           DateTime @default(now())
  updatedAt           DateTime @updatedAt
}
```

## `src/lib/org-linear-config.ts`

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

## `src/lib/linear.ts`

```ts
import { LinearClient } from "@linear/sdk";
import { getOrgLinearConfig } from "./org-linear-config";

export type CreateIssueInput = {
  title:       string;
  description: string;
  category:    "BUG" | "FEATURE" | "QUESTION" | "OTHER";
};

export type CreateIssueResult = {
  id:         string;  // GraphQL UUID — store as linearIssueId
  identifier: string;  // "ENG-42"   — store as linearIdentifier
  url:        string;
};

/**
 * Returns null if the org has no Linear config (silently skipped).
 * Throws on SDK / network errors so the caller can log and continue.
 */
export async function createLinearIssue(
  orgId: string,
  input: CreateIssueInput,
): Promise<CreateIssueResult | null> {
  const config = await getOrgLinearConfig(orgId);
  if (!config?.linearApiKey || !config?.linearTeamId) {
    return null; // No Linear integration configured — skip silently
  }

  const client = new LinearClient({ apiKey: config.linearApiKey });

  const description = [
    `**Submitted via Request Hub**`,
    ``,
    `- **Org:** \`${orgId}\``,
    `- **Category:** ${input.category}`,
    ``,
    `---`,
    ``,
    input.description,
  ].join("\n");

  const result = await client.createIssue({
    teamId:      config.linearTeamId,
    title:       input.title,
    description,
  });

  if (!result.success || !result.issue) {
    throw new Error("Linear createIssue returned an unsuccessful response");
  }

  // result.issue is itself a Promise — must await twice.
  const issue = await result.issue;
  return {
    id:         issue.id,
    identifier: issue.identifier,
    url:        issue.url,
  };
}

/**
 * Fetch teams for the provided API key so the org can pick one in settings.
 * Used by the settings page server action — never called in the request path.
 */
export async function fetchLinearTeams(
  apiKey: string,
): Promise<{ id: string; key: string; name: string }[]> {
  const client = new LinearClient({ apiKey });
  const teams  = await client.teams();
  return teams.nodes.map((t) => ({ id: t.id, key: t.key, name: t.name }));
}
```

## Wiring into the server action

```ts
// src/server/actions/requests.ts (relevant section)
import { createLinearIssue } from "@/lib/linear";

// After DB create:
try {
  const linearMeta = await createLinearIssue(orgId, {
    title:       parsed.data.title,
    description: parsed.data.description,
    category:    parsed.data.category,
  });
  if (linearMeta) {
    await tenantRequests(orgId).updateLinearLinkage(created.id, linearMeta);
  }
  // linearMeta === null means org has no Linear config — that's fine
} catch (err) {
  // Actual SDK / network error — log, don't fail the user's submission
  console.error("[submitRequest] Linear createIssue failed:", err);
}
```

## Settings page flow (implemented in Phase 7a)

The org admin navigates to `/settings`:

1. **Step 1 — API key + team:**
   - Enters their Personal Linear API key (write scope on Issues).
   - Clicks "Load teams" — calls `fetchLinearTeams(apiKey)` server action.
   - A `<Select>` appears with the teams returned.
   - Clicks "Save" — persists `linearApiKey` + `linearTeamId` via `saveOrgLinearApiConfig`.

2. **Step 2 — Webhook URL + secret:**
   - After saving, the page shows a read-only webhook URL:
     `https://<app-url>/api/webhooks/linear/<orgId>`
   - Instructions: "Create a webhook in Linear pointing to this URL. After Linear shows you the signing secret, paste it below."
   - Enters the secret in a password field.
   - Clicks "Save secret" — persists via `saveOrgLinearWebhookSecret`.

## Security notes (mention in Loom)

- **API keys in plain text** — acceptable for the brief. Production would use a secrets manager (AWS Secrets Manager, HashiCorp Vault) or envelope encryption at the DB column level.
- **Never return the full API key to the client** — the settings form shows a masked version (`lin_api_...last4`) once saved. The server action re-reads it from the DB when needed.
- **Webhook secret is org-specific** — each org's webhook is verified with their own secret. One org's compromised secret does not affect other orgs.

## Common mistakes

- **Reading `LINEAR_API_KEY` from `process.env`** — there is no global key. Always load from `getOrgLinearConfig(orgId)`.
- **Forgetting the `null` return** — if `createLinearIssue` returns `null`, do NOT call `updateLinearLinkage`. Only update if the result is non-null.
- **Awaiting `result.issue` only once** — `result.issue` is itself a Promise; `const issue = await result.issue` is required.
- **Storing only `linearIdentifier`** — webhooks arrive keyed by the GraphQL UUID (`linearIssueId`). Store both.
- **Letting Linear failures fail the user's submission** — the request is ours; Linear is a mirror. Always catch and continue.