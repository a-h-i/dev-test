---
name: linear-api-create-issue
description: Use this skill when you need to create a Linear issue from the Request Hub — i.e., wiring `linear.createIssue(...)` into the submit server action, persisting the resulting issue ID, or handling failures when Linear is unreachable. Covers the `@linear/sdk` setup, the `LINEAR_API_KEY` and `LINEAR_TEAM_ID` env vars, the issue payload shape, and the error/retry policy.
---

# Linear API: Create Issue

When a user submits a request, we mirror it as a Linear issue. The Linear issue ID and identifier go back on our `Request` row so we can correlate webhook updates later.

## Setup

```bash
pnpm add @linear/sdk
```

Get a personal API key from Linear: **Settings → Account → Security & Access → Personal API Keys → New API Key**. Give it Write scope on issues.

Get the team ID by visiting any issue in the team you want issues created in, then opening the URL — the team identifier is the prefix (e.g., "ENG"), and you can resolve the GraphQL `team.id` from the API. Easiest: run a one-off script:

```ts
// scripts/list-linear-teams.ts
import { LinearClient } from "@linear/sdk";

async function main() {
  const client = new LinearClient({ apiKey: process.env.LINEAR_API_KEY! });
  const teams = await client.teams();
  for (const t of teams.nodes) {
    console.log(`${t.key}\t${t.id}\t${t.name}`);
  }
}
main();
```

Run: `LINEAR_API_KEY=... pnpm tsx scripts/list-linear-teams.ts`. Copy the team `id` (a UUID) into `LINEAR_TEAM_ID`.

Env vars (already in `.env.example` — see `request-hub-architecture`):

```bash
LINEAR_API_KEY=lin_api_...
LINEAR_TEAM_ID=...   # GraphQL ID, NOT the "ENG" prefix
LINEAR_WEBHOOK_SECRET=...   # set in linear-webhook-handler skill
```

## The Linear client

```ts
// src/lib/linear.ts
import { LinearClient } from "@linear/sdk";

let _client: LinearClient | null = null;

function client(): LinearClient {
  if (!process.env.LINEAR_API_KEY) {
    throw new Error("LINEAR_API_KEY is not set");
  }
  _client ??= new LinearClient({ apiKey: process.env.LINEAR_API_KEY });
  return _client;
}

export type CreateIssueInput = {
  title: string;
  description: string;
  /** Used to tag the issue's tenant in Linear so admins can see which org it came from. */
  orgId: string;
  /** Used to prefix the description with metadata. */
  category: "BUG" | "FEATURE" | "QUESTION" | "OTHER";
};

export type CreateIssueResult = {
  /** GraphQL ID — store this on Request.linearIssueId */
  id: string;
  /** "ENG-42" — store this on Request.linearIdentifier for display */
  identifier: string;
  /** Direct link to the Linear issue */
  url: string;
};

export async function createLinearIssue(input: CreateIssueInput): Promise<CreateIssueResult> {
  const teamId = process.env.LINEAR_TEAM_ID;
  if (!teamId) throw new Error("LINEAR_TEAM_ID is not set");

  const description = formatDescription(input);

  const result = await client().createIssue({
    teamId,
    title: input.title,
    description,
    // Optional: a label per category to keep Linear views organized.
    // labelIds: [...],  // Resolve once on app start if you want this.
  });

  if (!result.success || !result.issue) {
    throw new Error("Linear createIssue returned an unsuccessful response");
  }

  const issue = await result.issue;
  return {
    id: issue.id,
    identifier: issue.identifier,
    url: issue.url,
  };
}

function formatDescription(input: CreateIssueInput): string {
  return [
    `**Submitted via Request Hub**`,
    ``,
    `- **Org:** ${input.orgId}`,
    `- **Category:** ${input.category}`,
    ``,
    `---`,
    ``,
    input.description,
  ].join("\n");
}
```

A few choices to flag:
- **One Linear team for all tenants.** Simpler. Tenant identity goes in the description as `**Org:** org_xxx`. If/when Ladd wants per-tenant Linear teams, that's a `Map<orgId, teamId>` config on env.
- **`createIssue` returns a Promise-of-Promise.** `result.issue` is itself awaitable — that's the SDK quirk, don't unwrap once and skip the second await.
- **Single client instance.** The SDK is heavy; reuse it.

## Wiring into the server action

```ts
// src/server/actions/requests.ts
"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireOrg } from "@/lib/auth";
import { tenantRequests } from "@/lib/tenant";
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

  // 1. Persist locally first (source of truth).
  const created = await tenantRequests(orgId).create({
    submittedById: userId,
    title: parsed.data.title,
    description: parsed.data.description,
    category: parsed.data.category,
  });

  // 2. Mirror to Linear. If this fails, we still own the request locally.
  let linearMeta: { id: string; identifier: string; url: string } | null = null;
  try {
    linearMeta = await createLinearIssue({
      title: parsed.data.title,
      description: parsed.data.description,
      orgId,
      category: parsed.data.category,
    });
    await tenantRequests(orgId).updateLinearLinkage(created.id, linearMeta);
  } catch (err) {
    // Don't fail the user submission. Log and continue.
    // Background reconciliation could retry later (out of scope for this brief).
    console.error("[submitRequest] Linear createIssue failed:", err);
  }

  // 3. Broadcast to other tabs/devices on this org's channel.
  await pusherServer.trigger(`private-org-${orgId}`, "request:created", {
    id: created.id,
    title: created.title,
    category: created.category,
    status: created.status,
    createdAt: created.createdAt.toISOString(),
    linearIdentifier: linearMeta?.identifier ?? null,
  });

  revalidatePath("/requests");
  return { status: "success", id: created.id };
}
```

You'll need to add `updateLinearLinkage` to `tenantRequests`:

```ts
// src/lib/tenant.ts (extend the helper)
updateLinearLinkage: (id: string, meta: { id: string; identifier: string }) =>
  prisma.request.update({
    where: { id }, // safe: we already loaded the row scoped by orgId above
    data: {
      linearIssueId: meta.id,
      linearIdentifier: meta.identifier,
    },
  }),
```

## Why local-first, then Linear

The order matters. Two constraints:

1. **The user-facing source of truth is our DB**, not Linear. If Linear is down, we still want the request saved.
2. **The Linear issue ID is needed for the webhook path** to work. If we never get one, that request will never receive automatic status updates — but admins can still update it manually.

So: persist → try Linear → record the linkage if it worked → broadcast either way → return success. The user's submission shouldn't depend on Linear being healthy.

## Failure modes

- **`LINEAR_API_KEY` missing or wrong** — the SDK throws at first call. We catch in the action and continue. The request appears in the user's list with no Linear identifier; admins can manually update status.
- **Rate limit** — Linear's API rate-limits per token. For a request hub at this scale we're far below limits. If you hit them, the SDK throws; same handling applies.
- **Network error / timeout** — same.

For this brief, "log and continue" is the right tradeoff. A retry queue (BullMQ, Inngest, etc.) would be the production answer; mention this in the Loom as a known shortcut.

## Local testing without burning issues

When iterating, you'll create a lot of test issues. Two suggestions:

1. **Use a separate Linear team** called "Sandbox" or similar. Don't pollute the real engineering board.
2. **Bulk-delete after a session** with a small script:

```ts
// scripts/clean-linear-sandbox.ts
import { LinearClient } from "@linear/sdk";
const client = new LinearClient({ apiKey: process.env.LINEAR_API_KEY! });

async function main() {
  const team = process.env.LINEAR_TEAM_ID!;
  const issues = await client.issues({
    filter: { team: { id: { eq: team } } },
    first: 100,
  });
  for (const issue of issues.nodes) {
    await client.deleteIssue(issue.id);
    console.log(`✓ deleted ${issue.identifier}`);
  }
}
main();
```

Use with care — this nukes everything in that team.

## Common mistakes

- **Using `team.key` ("ENG") as `LINEAR_TEAM_ID`** — that's the human prefix. The SDK wants the GraphQL UUID. Run `list-linear-teams.ts` to get it.
- **Awaiting `result.issue` only once** — `result.issue` is a Promise itself; `const issue = await result.issue;` is required.
- **Letting Linear failures fail the user's submission** — bad UX and bad architecture. The request is ours; Linear is a mirror.
- **Storing only `linearIdentifier`** — webhooks come keyed by the GraphQL `issueId`, not the human identifier. Store both.
- **Creating the Linear client at module top level** — fine in production but in tests / dev with hot reload it can leak; use the lazy `client()` accessor pattern shown above.
- **Putting the Linear team mapping per-org without a real reason** — adds config burden on Fletcher. One team, tenant in description, is enough for the brief. If asked, mention the per-tenant team option as a future improvement.
