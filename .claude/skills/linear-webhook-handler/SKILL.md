---
name: linear-webhook-handler
description: Use this skill when implementing or modifying the Linear webhook receiver at `src/app/api/webhooks/linear/[orgId]/route.ts`. Each org has its own webhook URL and signing secret stored in `OrgLinearConfig`. Covers per-org HMAC verification (no global LINEAR_WEBHOOK_SECRET), the raw-body requirement, timestamp replay window, status mapping, idempotency, and Pusher broadcast.
---

# Linear Webhook Handler (Per-Org)

Each organisation has its own webhook URL:

```
POST /api/webhooks/linear/{orgId}
```

Linear sends events to `https://<app-url>/api/webhooks/linear/<orgId>`. We verify the HMAC using the org's `linearWebhookSecret` from `OrgLinearConfig`. If the org has no config, or the webhook secret hasn't been saved yet, we return `200` silently — that org simply hasn't configured webhooks.

There is **no global `LINEAR_WEBHOOK_SECRET`** env var. Every webhook call reads the secret from the DB.

## Setup (per org, done in the settings UI — Phase 7a)

1. Org admin navigates to `/settings`, enters their Linear API key, selects a team, and saves.
2. The settings page shows the org-specific webhook URL (read-only):
   `https://<app-url>/api/webhooks/linear/<orgId>`
3. The admin creates a webhook in Linear pointing at this URL (resource type: Issues).
4. Linear shows a signing secret. The admin pastes it back into the settings form.
5. The secret is saved to `OrgLinearConfig.linearWebhookSecret`.

For local dev, expose with ngrok: `ngrok http 3000`. Use the ngrok URL in step 2.

## `src/app/api/webhooks/linear/[orgId]/route.ts`

```ts
import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { StatusEventSource } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getOrgLinearConfig } from "@/lib/org-linear-config";
import { tenantRequests } from "@/lib/tenant";
import { mapLinearStateToStatus } from "@/lib/linear-status";
import { pusherServer } from "@/lib/pusher-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const REPLAY_WINDOW_MS = 60_000;

function verifySignature(
  rawBody: string,
  signature: string,
  secret: string,
): boolean {
  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");
  try {
    return crypto.timingSafeEqual(
      Buffer.from(expected, "hex"),
      Buffer.from(signature, "hex"),
    );
  } catch {
    // Buffer lengths differ — signature is malformed hex.
    return false;
  }
}

export async function POST(
  req: NextRequest,
  props: { params: Promise<{ orgId: string }> },
) {
  // Next.js 16: params is a Promise — must await.
  const { orgId } = await props.params;

  // 1. Look up this org's Linear config. If none or no secret → 200 (not configured yet).
  const config = await getOrgLinearConfig(orgId);
  if (!config?.linearWebhookSecret) {
    return new NextResponse(null, { status: 200 });
  }

  // 2. Raw body — MUST read as text before any parsing; Linear signs the exact bytes.
  const rawBody = await req.text();
  const signature = req.headers.get("linear-signature") ?? "";

  if (!signature) {
    return new NextResponse("missing signature", { status: 401 });
  }

  if (!verifySignature(rawBody, signature, config.linearWebhookSecret)) {
    console.warn("[linear-webhook] signature mismatch for org", orgId);
    return new NextResponse("invalid signature", { status: 401 });
  }

  let payload: any;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return new NextResponse("invalid JSON", { status: 400 });
  }

  // 3. Replay window: reject events older than 60 seconds.
  const ts = Number(payload.webhookTimestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > REPLAY_WINDOW_MS) {
    console.warn("[linear-webhook] stale timestamp", { orgId, ts });
    return new NextResponse("stale", { status: 401 });
  }

  // 4. Only handle Issue events.
  if (payload.type !== "Issue") {
    return new NextResponse(null, { status: 200 });
  }

  // 5. Look up our local Request by linearIssueId, scoped to this org.
  const linearIssueId = payload.data?.id as string | undefined;
  if (!linearIssueId) return new NextResponse(null, { status: 200 });

  const localRequest = await prisma.request.findFirst({
    where: { linearIssueId, orgId },
  });
  if (!localRequest) {
    // Issue we don't track (or belongs to a different org). Return 200.
    return new NextResponse(null, { status: 200 });
  }

  // 6. Map action to status change.
  if (payload.action === "remove") {
    await tenantRequests(orgId).updateStatus(
      localRequest.id,
      "CANCELLED",
      StatusEventSource.linear_webhook,
    );
    await pusherServer.trigger(
      `private-org-${orgId}`,
      "request:status",
      { id: localRequest.id, status: "CANCELLED", updatedAt: new Date().toISOString() },
    );
    return new NextResponse(null, { status: 200 });
  }

  if (payload.action === "update" || payload.action === "create") {
    const stateType = payload.data?.state?.type as string | undefined;
    if (!stateType) return new NextResponse(null, { status: 200 });

    const newStatus = mapLinearStateToStatus(stateType);

    if (newStatus === localRequest.status) {
      return new NextResponse(null, { status: 200 }); // idempotent — no write needed
    }

    await tenantRequests(orgId).updateStatus(
      localRequest.id,
      newStatus,
      StatusEventSource.linear_webhook,
    );
    await pusherServer.trigger(
      `private-org-${orgId}`,
      "request:status",
      { id: localRequest.id, status: newStatus, updatedAt: new Date().toISOString() },
    );
    return new NextResponse(null, { status: 200 });
  }

  return new NextResponse(null, { status: 200 });
}
```

## Public route registration

`/api/webhooks/linear/[orgId]` must be in `isPublicRoute` in `src/proxy.ts`:

```ts
const isPublicRoute = createRouteMatcher([
  "/",
  "/sign-in(.*)",
  "/sign-up(.*)",
  "/api/webhooks/(.*)",  // covers /api/webhooks/linear/<orgId>
]);
```

The wildcard already covers the dynamic segment — no change needed if this pattern is in place.

## Security model

- **One URL per org** — each org's webhook points to `.../linear/<orgId>`. Org A's events only route to Org A's handler.
- **Per-org secret** — `linearWebhookSecret` is fetched from `OrgLinearConfig` keyed by the URL's `orgId`. One org's leaked secret doesn't affect others.
- **Double scope guard** — after finding the request by `linearIssueId`, we also filter by `orgId`. Even if two orgs share a Linear workspace, their issues won't cross-contaminate.
- **Timing-safe HMAC** — `crypto.timingSafeEqual` prevents timing attacks. The try/catch handles mismatched buffer lengths (malformed hex strings).

## Status mapping

Uses `state.type` (a stable enum) not `state.name` (user-customizable per team):

| Linear `state.type` | Our `RequestStatus` |
|---|---|
| `triage`, `backlog`, `unstarted` | `PENDING` |
| `started` | `IN_PROGRESS` |
| `completed` | `DONE` |
| `cancelled` | `CANCELLED` |

`BLOCKED` has no Linear equivalent — manual updates only.

## Idempotency

Three layers:
1. **Status equality check** — if `newStatus === localRequest.status`, return 200, no write.
2. **Transaction-level** — `tenantRequests().updateStatus()` also checks inside the `$transaction` and skips if statuses match.
3. **`linearIssueId @unique`** — only one Request row per Linear issue.

Replaying the same webhook is safe.

## Verifying locally

1. `pnpm dev`
2. `ngrok http 3000` — copy the `https://*.ngrok-free.app` URL.
3. In Linear settings, set the org's webhook URL to `https://<ngrok>.ngrok-free.app/api/webhooks/linear/<orgId>`.
4. Submit a request via the app (creates a `linearIssueId`).
5. Move the issue to "In Progress" in Linear.
6. Watch the terminal for `[query] UPDATE "Request"`.
7. Reload `/requests` — the card status should be "In Progress".

## What we're NOT doing (mention in Loom)

- **Out-of-order delivery** — events can arrive reordered; we apply last-write-wins. Production fix: store `payload.data.updatedAt` from Linear and only apply if newer than the current update.
- **Retry queue** — if `pusherServer.trigger` fails, the broadcast is lost. Production fix: enqueue and retry.
- **Signature failure alerting** — we log and 401. Production: alert on repeated failure patterns.

## Common mistakes

- **`req.json()` before `req.text()`** — re-stringification breaks the HMAC. Always `req.text()` first.
- **Trusting `orgId` from the payload body** — always use the URL param `orgId`; that's what determines which org's secret to use for verification.
- **Returning 4xx for unknown issues** — Linear retries on 4xx. Return 200 when the issue just isn't tracked.
- **`state.name` instead of `state.type`** — breaks when teams rename their workflow states.
- **Missing `dynamic = "force-dynamic"`** — Next.js may try to statically optimize the route.
- **Missing `runtime = "nodejs"`** — required for `node:crypto`.
- **No buffer-length guard in `timingSafeEqual`** — crashes with `ERR_CRYPTO_TIMINGSAFEEQUAL_LENGTH` on malformed hex; the try/catch handles this.
- **Webhook path behind Clerk auth** — Linear has no Clerk session; add `/api/webhooks/(.*)` to `isPublicRoute`.