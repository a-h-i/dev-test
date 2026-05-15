# Phase 7: Linear Integration

> **Status:** - [ ] Complete

**Goal:** Wire the per-org Linear SDK into the `submitRequest` server action. `createLinearIssue(orgId, input)` reads the org's API key and team from `OrgLinearConfig`. Returns `null` if the org has no config — the action silently skips Linear. The request is saved locally either way.

**Prerequisite:** Phase 6 complete. `OrgLinearConfig` table and `src/lib/org-linear-config.ts` exist (Phase 2). `@linear/sdk` is installed (Phase 1). Note: end-to-end testing (requests creating Linear issues) requires Phase 7a (settings page) to be done so the org has a config row.

---

## Files Created / Modified

| Action | Path |
|---|---|
| Create | `src/lib/linear.ts` |
| Modify | `src/server/actions/requests.ts` |

---

## Steps

- [ ] **1. Write `src/lib/linear.ts`**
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

- [ ] **2. Update `src/server/actions/requests.ts`** — add Linear call after DB write

  Replace the full file content:
  ```ts
  "use server";

  import { z } from "zod";
  import { revalidatePath } from "next/cache";
  import { StatusEventSource } from "@prisma/client";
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

    // 2. Mirror to Linear. Returns null if org has no Linear config (silently skipped).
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
      // Actual SDK / network error — log, don't fail the user's submission.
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
    await tenantRequests(orgId).updateStatus(
      requestId, toStatus, StatusEventSource.manual, userId,
    );
    // Pusher trigger added in Phase 9.
    revalidatePath("/requests");
  }
  ```

- [ ] **3. Verify: org with no Linear config**
  ```bash
  pnpm dev
  ```
  - Ensure there is no `OrgLinearConfig` row for your test org (or use a fresh org without settings configured).
  - Submit a new request via the form.
  - The request should appear in the list with **no** `linearIdentifier` badge — no error shown to user, no `[submitRequest] Linear createIssue failed` log line.

- [ ] **4. Verify: org with Linear config (requires Phase 7a)**
  - Complete Phase 7a first to populate `OrgLinearConfig` via the settings page.
  - Submit a request — the Linear issue should be created and `linearIdentifier` should appear on the card.
  - Check the Linear board to confirm the new issue was created.

- [ ] **5. Commit**
  ```bash
  git add src/lib/linear.ts src/server/actions/requests.ts
  git commit -m "feat: Linear integration — per-org createIssue on submit, silent skip if no config"
  ```

---

## Playwright note
Playwright does not test Linear directly (it would create real issues in Linear and pollute the board). The E2E tests in Phase 12 verify the UI flow (submit → card appears) and trust that `linearIdentifier` appearing on the card confirms the Linear SDK call succeeded.

---

- [ ] **Phase 7 complete** ✓