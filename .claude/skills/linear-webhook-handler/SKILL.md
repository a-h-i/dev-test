---
name: linear-webhook-handler
description: Use this skill when implementing or modifying the Linear webhook receiver at `/api/webhooks/linear/route.ts`. Covers signature verification with the official `LinearWebhookClient`, the raw-body requirement (Next.js route handlers and Linear's HMAC), the timestamp replay window, mapping Linear state changes to our `RequestStatus` enum, idempotency, and triggering the Pusher broadcast that pushes the update to the browser.
---

# Linear Webhook Handler

The webhook is the path by which Linear status changes show up in the browser without a refresh. It's also the most security-sensitive route in the app — anyone on the internet can POST to it, so signature verification has to be airtight.

## Setup

1. In Linear: **Settings → API → Webhooks → New webhook**
2. URL: `https://<your-deploy>/api/webhooks/linear`
3. Resource types: **Issues** (we only need issue updates for this brief)
4. Copy the **signing secret** into `LINEAR_WEBHOOK_SECRET`.

For local dev, expose your local server with ngrok:

```bash
ngrok http 3000
# point Linear's webhook URL at https://<random>.ngrok-free.app/api/webhooks/linear
```

## The route handler

```ts
// src/app/api/webhooks/linear/route.ts
import { NextRequest, NextResponse } from "next/server";
import { LinearWebhookClient } from "@linear/sdk/webhooks";
import { prisma } from "@/lib/db";
import { tenantRequests } from "@/lib/tenant";
import { mapLinearStateToStatus } from "@/lib/linear-status";
import { pusherServer } from "@/lib/pusher-server";

export const runtime = "nodejs";          // node:crypto needed
export const dynamic = "force-dynamic";   // never cache
export const preferredRegion = "auto";

const REPLAY_WINDOW_MS = 60_000; // 60s

let _webhookClient: LinearWebhookClient | null = null;
function webhookClient() {
  const secret = process.env.LINEAR_WEBHOOK_SECRET;
  if (!secret) throw new Error("LINEAR_WEBHOOK_SECRET is not set");
  _webhookClient ??= new LinearWebhookClient(secret);
  return _webhookClient;
}

export async function POST(req: NextRequest) {
  // 1. RAW BODY — must read as text BEFORE any JSON.parse.
  //    Linear's signature is over the exact bytes; re-stringifying breaks it.
  const rawBody = await req.text();
  const signature = req.headers.get("linear-signature");

  if (!signature) {
    return new NextResponse("missing signature", { status: 401 });
  }

  // 2. Verify HMAC-SHA256 signature.
  let payload: any;
  try {
    payload = webhookClient().parseData(rawBody, signature);
  } catch (err) {
    console.warn("[linear-webhook] invalid signature");
    return new NextResponse("invalid signature", { status: 401 });
  }

  // 3. Replay window: timestamp must be within 60 seconds.
  const ts = Number(payload.webhookTimestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > REPLAY_WINDOW_MS) {
    console.warn("[linear-webhook] timestamp out of replay window", { ts });
    return new NextResponse("stale", { status: 401 });
  }

  // 4. Only handle Issue events. Anything else → 200 (we accepted it, no action).
  if (payload.type !== "Issue") {
    return new NextResponse(null, { status: 200 });
  }

  // 5. Look up our local request by linearIssueId.
  //    The webhook is the trust boundary; we use the unique linearIssueId
  //    to learn which tenant this event belongs to.
  const linearIssueId = payload.data?.id;
  if (!linearIssueId) return new NextResponse(null, { status: 200 });

  const localRequest = await prisma.request.findUnique({
    where: { linearIssueId },
  });
  if (!localRequest) {
    // We don't track this issue (probably created directly in Linear).
    // Return 200 so Linear doesn't retry this forever.
    return new NextResponse(null, { status: 200 });
  }

  // 6. Decide what changed.
  if (payload.action === "remove") {
    // Issue deleted in Linear. Mark cancelled locally.
    const updated = await tenantRequests(localRequest.orgId).updateStatus(
      localRequest.id,
      "CANCELLED",
      "linear-webhook",
    );
    await broadcastStatus(localRequest.orgId, updated.id, "CANCELLED");
    return new NextResponse(null, { status: 200 });
  }

  if (payload.action === "update" || payload.action === "create") {
    const stateType = payload.data?.state?.type;
    if (!stateType) return new NextResponse(null, { status: 200 });

    const newStatus = mapLinearStateToStatus(stateType);
    if (newStatus === localRequest.status) {
      // Idempotent: no-op if state didn't actually change for us.
      return new NextResponse(null, { status: 200 });
    }

    const updated = await tenantRequests(localRequest.orgId).updateStatus(
      localRequest.id,
      newStatus,
      "linear-webhook",
    );
    await broadcastStatus(localRequest.orgId, updated.id, newStatus);
    return new NextResponse(null, { status: 200 });
  }

  // Unknown action — accepted but ignored.
  return new NextResponse(null, { status: 200 });
}

async function broadcastStatus(
  orgId: string,
  requestId: string,
  status: string,
) {
  await pusherServer.trigger(`private-org-${orgId}`, "request:status", {
    id: requestId,
    status,
    updatedAt: new Date().toISOString(),
  });
}
```

## The non-obvious bits

### Raw body, not parsed

Next.js route handlers don't auto-parse JSON unless you call `req.json()`. We call `req.text()` instead and pass that exact string to `parseData`. If you do this:

```ts
// ❌ wrong
const body = await req.json();
const ok = webhookClient.verify(JSON.stringify(body), signature);
```

…the signature will fail. JSON re-stringification reorders keys, changes whitespace, escapes Unicode differently. The HMAC is over the exact bytes Linear sent.

### Timestamp replay window

Linear includes `webhookTimestamp` (UNIX ms) in every payload. Reject anything older than 60 seconds. Without this check, an attacker who captured one valid webhook could replay it indefinitely.

### Always return 200 for events we don't handle

Linear retries non-2xx responses with exponential backoff. If we return 4xx for "issue we don't track," we'll get pounded. If we return 5xx for our own bugs, also retried. The pattern: validate signature → if it's good, return 200 → do work in the foreground for this brief (it's fast); for higher volume, queue and ack.

### Status mapping uses `state.type`, not `state.name`

Workflow state names are per-team-per-organization-customizable. "Done", "Shipped", "Resolved" all mean the same thing. The `state.type` enum is fixed and stable: `triage | backlog | unstarted | started | completed | cancelled`. Map on type. Code is in `prisma-tenant-scoped-schema`.

### Why find by `linearIssueId` first

Webhooks have no session and no `orgId` from the request. We learn `orgId` by looking up the Request row that has this `linearIssueId`. That row was created by an authenticated user inside an org, so its `orgId` is trustworthy. From that point on we use `tenantRequests(orgId)` and broadcast to that org's private channel.

If `linearIssueId` doesn't match anything, the event is for an issue we didn't create — return 200, do nothing. Don't try to "discover" tenancy from anywhere else.

## Verifying locally

A simple curl with a hand-rolled signature is awkward; easiest is to actually trigger Linear: change a workflow state on a test issue you created via the app. Watch your terminal for the webhook log line.

If you want a unit test, here's the shape:

```ts
// __tests__/webhook.test.ts (Vitest example)
import crypto from "node:crypto";

function sign(body: string, secret: string) {
  return crypto.createHmac("sha256", secret).update(body).digest("hex");
}

test("rejects invalid signature", async () => {
  const body = JSON.stringify({ type: "Issue", action: "update", webhookTimestamp: Date.now() });
  const res = await POST(makeRequest(body, "deadbeef"));
  expect(res.status).toBe(401);
});

test("accepts valid signature", async () => {
  process.env.LINEAR_WEBHOOK_SECRET = "test-secret";
  const body = JSON.stringify({
    type: "Issue",
    action: "update",
    webhookTimestamp: Date.now(),
    data: { id: "issue_123", state: { type: "started" } },
  });
  const sig = sign(body, "test-secret");
  const res = await POST(makeRequest(body, sig));
  expect(res.status).toBe(200);
});
```

(You'd seed the DB with a `Request` whose `linearIssueId` is `"issue_123"` for the second test to actually move state.)

## Idempotency

Three layers:

1. **State equality short-circuit.** If our local status already equals the mapped new status, return 200 without writing.
2. **Single-transaction status update.** `tenantRequests().updateStatus()` is wrapped in `prisma.$transaction` and skips the write if `current.status === toStatus`. See `prisma-tenant-scoped-schema`.
3. **`linearIssueId` is `@unique`.** A second create of the same issue can't happen by accident because we look up by this key.

These three together mean: replaying a webhook is safe; reordering doesn't corrupt state (last-write-wins); a webhook for an unknown issue is a no-op.

## What we're NOT doing (and should mention in Loom)

- **Out-of-order delivery.** Real Linear can fire two webhooks where the second logically precedes the first. Our handler is last-write-wins, so a Done → In Progress sequence might overwrite. To fix: store `payload.data.updatedAt` from Linear and only apply if newer. Acceptable shortcut for the brief.
- **Retry queue.** If Pusher's `trigger` fails (rare), the broadcast is lost; the next page load will pull the latest from the DB. For production: enqueue and retry.
- **Audit of failed signatures.** We log and 401. In production we'd alert on a pattern of failures (potential attacker probing).

Mention these in the Loom under "tradeoffs and shortcuts."

## Common mistakes

- **Calling `req.json()` first** — re-stringification breaks signature verification. `req.text()` always.
- **Forgetting `dynamic = "force-dynamic"`** — Next.js may try to optimize the route and cache its response, which is wrong for webhooks.
- **Forgetting `runtime = "nodejs"`** — fine by default, but if the project later configures edge globally, the webhook will silently break (no `node:crypto`).
- **Returning 4xx for "issue we don't track"** — Linear will retry, generating noise. Return 200.
- **Using `state.name` instead of `state.type`** — breaks as soon as someone renames a workflow state in Linear.
- **Putting the webhook path behind Clerk auth** — Linear has no session; `clerkMiddleware()` will redirect, webhook fails. Add `/api/webhooks/(.*)` to `isPublicRoute` in `proxy.ts`.
- **Missing timestamp check** — opens a replay window. Always check `Math.abs(Date.now() - ts) <= 60_000`.
- **Broadcasting to a public channel** — anyone could subscribe to `private-org-${orgId}` if the channel weren't private-prefixed and properly auth-gated. Use `private-` prefix and the auth endpoint in `pusher-realtime-channels`.
