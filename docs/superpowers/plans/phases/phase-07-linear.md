# Phase 7: Linear Integration

> **Status:** - [ ] Complete

**Goal:** Wire the Linear SDK into the submit server action so every new request auto-creates a Linear issue. Persist `linearIssueId` and `linearIdentifier` on the request row so the webhook (Phase 8) can find the right request by issue ID.

**Prerequisite:** Phase 6 complete. Linear API key and team ID obtained.

---

## Linear Setup (one-time)

- [ ] **A. Create a Linear API key**
  Settings → Security & Access → Personal API Keys → New key (Write scope on Issues).
  Copy the value into `LINEAR_API_KEY` in `.env.local`.

- [ ] **B. Get the team ID**
  ```bash
  LINEAR_API_KEY=lin_api_... pnpm tsx scripts/list-linear-teams.ts
  ```
  Copy the UUID (not the "ENG" prefix) into `LINEAR_TEAM_ID` in `.env.local`.

- [ ] **C. Create a webhook in Linear**
  Settings → API → Webhooks → New webhook:
  - URL: `https://<your-ngrok-or-vercel>/api/webhooks/linear`
  - Resource types: **Issues**
  - Copy the signing secret into `LINEAR_WEBHOOK_SECRET` in `.env.local`.

---

## Files Created / Modified

| Action | Path |
|---|---|
| Create | `src/lib/linear.ts` |
| Create | `scripts/list-linear-teams.ts` |
| Modify | `src/server/actions/requests.ts` |

---

## Steps

- [ ] **1. Write `scripts/list-linear-teams.ts`** (discovery helper)
  ```ts
  import { LinearClient } from "@linear/sdk";

  async function main() {
    const client = new LinearClient({ apiKey: process.env.LINEAR_API_KEY! });
    const teams = await client.teams();
    for (const t of teams.nodes) {
      console.log(`key=${t.key}\tid=${t.id}\tname=${t.name}`);
    }
  }
  main();
  ```

- [ ] **2. Write `src/lib/linear.ts`**
  ```ts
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
    title:       string;
    description: string;
    orgId:       string;
    category:    "BUG" | "FEATURE" | "QUESTION" | "OTHER";
  };

  export type CreateIssueResult = {
    id:         string;  // GraphQL UUID — store as linearIssueId
    identifier: string;  // "ENG-42"   — store as linearIdentifier
    url:        string;
  };

  export async function createLinearIssue(
    input: CreateIssueInput,
  ): Promise<CreateIssueResult> {
    const teamId = process.env.LINEAR_TEAM_ID;
    if (!teamId) throw new Error("LINEAR_TEAM_ID is not set");

    const description = [
      `**Submitted via Request Hub**`,
      ``,
      `- **Org:** \`${input.orgId}\``,
      `- **Category:** ${input.category}`,
      ``,
      `---`,
      ``,
      input.description,
    ].join("\n");

    const result = await client().createIssue({
      teamId,
      title: input.title,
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
  ```

- [ ] **3. Update `src/server/actions/requests.ts`** — add Linear call after DB write

  Replace the body of `submitRequest` (keep the schema and type export the same):
  ```ts
  "use server";

  import { z } from "zod";
  import { revalidatePath } from "next/cache";
  import { requireOrg } from "@/lib/auth";
  import { tenantRequests } from "@/lib/tenant";
  import { createLinearIssue } from "@/lib/linear";

  const SubmitSchema = z.object({
    title:       z.string().min(3, "Title must be at least 3 characters").max(200),
    category:    z.enum(["BUG", "FEATURE", "QUESTION", "OTHER"]),
    description: z.string().min(10, "Description must be at least 10 characters").max(5000),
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
      title:       formData.get("title"),
      category:    formData.get("category"),
      description: formData.get("description"),
    });

    if (!parsed.success) {
      return {
        status: "error",
        message: "Please fix the errors below.",
        fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
      };
    }

    const { userId, orgId } = await requireOrg();

    // 1. Persist locally first — source of truth.
    const created = await tenantRequests(orgId).create({
      submittedById: userId,
      title:         parsed.data.title,
      description:   parsed.data.description,
      category:      parsed.data.category,
    });

    // 2. Mirror to Linear. If this fails, the request still exists locally.
    try {
      const linearMeta = await createLinearIssue({
        title:       parsed.data.title,
        description: parsed.data.description,
        orgId,
        category:    parsed.data.category,
      });
      await tenantRequests(orgId).updateLinearLinkage(created.id, linearMeta);
    } catch (err) {
      // Log and continue — user submission must not depend on Linear being healthy.
      console.error("[submitRequest] Linear createIssue failed:", err);
    }

    // Pusher trigger added in Phase 9.

    revalidatePath("/requests");
    return { status: "success", id: created.id };
  }

  export async function updateRequestStatus(
    requestId: string,
    toStatus: import("@prisma/client").RequestStatus,
  ) {
    const { userId, orgId } = await requireOrg();
    await tenantRequests(orgId).updateStatus(requestId, toStatus, "manual", userId);
    // Pusher trigger added in Phase 9.
    revalidatePath("/requests");
  }
  ```

- [ ] **4. Verify Linear issue is created on submit**
  ```bash
  pnpm dev
  ```
  - Submit a new request.
  - Open Linear → the team board should show a new issue whose description contains the org ID and category.
  - Back in the app, the card should now show the `linearIdentifier` (e.g., "ENG-5").

- [ ] **5. Verify Linear failure is handled gracefully**
  - Temporarily set `LINEAR_API_KEY=invalid` in `.env.local`.
  - Restart dev server, submit a request.
  - The request should appear in the list with no `linearIdentifier` — no error shown to user.
  - Restore the correct key.

- [ ] **6. Commit**
  ```bash
  git add src/lib/linear.ts src/server/actions/requests.ts scripts/list-linear-teams.ts
  git commit -m "feat: Linear integration — createIssue on submit, persist linearIssueId"
  ```

---

## Playwright note
Playwright does not test Linear directly (it would create real issues and pollute the board). The E2E tests in Phase 12 verify the UI flow (submit → card appears) and trust that the Linear call happened if `linearIdentifier` is visible on the card.

---

- [ ] **Phase 7 complete** ✓