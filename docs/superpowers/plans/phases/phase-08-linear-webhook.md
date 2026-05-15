# Phase 8: Linear Webhook Handler

> **Status:** - [ ] Complete

**Goal:** Receive Linear status-change events at `POST /api/webhooks/linear/[orgId]`, verify the per-org HMAC-SHA256 signature from `OrgLinearConfig.linearWebhookSecret`, enforce a 60-second replay window, map the Linear state type to our `RequestStatus` enum, update the DB, and broadcast a Pusher event to the org's private channel. (Pusher server client is set up in this phase; the browser-side subscription comes in Phase 9.)

**Prerequisite:** Phase 7 complete. Orgs must have configured their Linear webhook in the settings page (Phase 7a) — specifically `linearWebhookSecret` must be set — for end-to-end testing. ngrok running for local tests.

---

## Files Created / Modified

| Action | Path |
|---|---|
| Create | `src/app/api/webhooks/linear/[orgId]/route.ts` |
| Create | `src/lib/pusher-server.ts` |

---

## Steps

- [ ] **1. Write `src/lib/pusher-server.ts`** (needed by the webhook before Phase 9 wires the client)
  ```ts
  import Pusher from "pusher";

  let _server: Pusher | null = null;

  export const pusherServer: Pusher = new Proxy({} as Pusher, {
    get(_t, prop) {
      if (!_server) {
        const {
          PUSHER_APP_ID,
          PUSHER_KEY,
          PUSHER_SECRET,
          PUSHER_CLUSTER,
        } = process.env;
        if (!PUSHER_APP_ID || !PUSHER_KEY || !PUSHER_SECRET || !PUSHER_CLUSTER) {
          throw new Error("Pusher server env vars are not all set");
        }
        _server = new Pusher({
          appId:   PUSHER_APP_ID,
          key:     PUSHER_KEY,
          secret:  PUSHER_SECRET,
          cluster: PUSHER_CLUSTER,
          useTLS:  true,
        });
      }
      return Reflect.get(_server, prop);
    },
  });
  ```

- [ ] **2. Write `src/app/api/webhooks/linear/[orgId]/route.ts`**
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
      return false; // malformed hex — lengths differ
    }
  }

  export async function POST(
    req: NextRequest,
    props: { params: Promise<{ orgId: string }> },
  ) {
    // Next.js 16: params is a Promise — must await.
    const { orgId } = await props.params;

    // 1. Look up this org's config. If none or no webhook secret → 200 silently.
    const config = await getOrgLinearConfig(orgId);
    if (!config?.linearWebhookSecret) {
      return new NextResponse(null, { status: 200 });
    }

    // 2. Raw body — MUST read as text before any parsing; Linear signs the exact bytes.
    const rawBody  = await req.text();
    const signature = req.headers.get("linear-signature") ?? "";

    if (!signature) {
      return new NextResponse("missing signature", { status: 401 });
    }

    if (!verifySignature(rawBody, signature, config.linearWebhookSecret)) {
      console.warn("[linear-webhook] signature verification failed for org", orgId);
      return new NextResponse("invalid signature", { status: 401 });
    }

    let payload: any;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return new NextResponse("invalid JSON", { status: 400 });
    }

    // 3. Replay window.
    const ts = Number(payload.webhookTimestamp);
    if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > REPLAY_WINDOW_MS) {
      console.warn("[linear-webhook] stale timestamp", ts);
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
      await tenantRequests(localRequest.orgId).updateStatus(
        localRequest.id, "CANCELLED", StatusEventSource.linear_webhook,
      );
      await pusherServer.trigger(
        `private-org-${localRequest.orgId}`,
        "request:status",
        { id: localRequest.id, status: "CANCELLED", updatedAt: new Date().toISOString() },
      );
      return new NextResponse(null, { status: 200 });
    }

    if (payload.action === "update" || payload.action === "create") {
      const stateType = payload.data?.state?.type as string | undefined;
      if (!stateType) return new NextResponse(null, { status: 200 });

      const newStatus = mapLinearStateToStatus(stateType);

      // Idempotency: skip if status hasn't changed for us.
      if (newStatus === localRequest.status) {
        return new NextResponse(null, { status: 200 });
      }

      await tenantRequests(localRequest.orgId).updateStatus(
        localRequest.id, newStatus, StatusEventSource.linear_webhook,
      );
      await pusherServer.trigger(
        `private-org-${localRequest.orgId}`,
        "request:status",
        { id: localRequest.id, status: newStatus, updatedAt: new Date().toISOString() },
      );
      return new NextResponse(null, { status: 200 });
    }

    return new NextResponse(null, { status: 200 });
  }
  ```

- [ ] **3. Confirm `/api/webhooks/(.*)` is in `isPublicRoute`**

  Verify `src/proxy.ts` already has:
  ```ts
  "/api/webhooks/(.*)",
  ```
  in `isPublicRoute`. If not, add it now. The wildcard covers `/api/webhooks/linear/<orgId>`.

- [ ] **4. Set up ngrok for local webhook testing**
  ```bash
  ngrok http 3000
  ```
  Copy the `https://*.ngrok-free.app` URL.
  In the app's `/settings` page for your test org, copy the displayed webhook URL (it shows `<appUrl>/api/webhooks/linear/<orgId>`).
  Replace `<appUrl>` with your ngrok URL, then update the webhook URL in Linear → Settings → API → Webhooks.

- [ ] **5. Verify the webhook end-to-end**
  - Start the dev server: `pnpm dev`
  - Ensure your test org has a complete `OrgLinearConfig` (API key + team + webhook secret) via `/settings`.
  - Submit a new request (so it gets a `linearIssueId`).
  - In Linear, move the corresponding issue to "In Progress" state.
  - Watch the terminal — expect `[query] UPDATE "Request" ...`.
  - Reload `/requests` in the browser — the card should now show the "In Progress" badge.
  - *(Real-time update without reload comes in Phase 9.)*

- [ ] **6. Test replay rejection**
  ```bash
  curl -X POST http://localhost:3000/api/webhooks/linear/<orgId> \
    -H "Content-Type: application/json" \
    -H "linear-signature: deadbeef" \
    -d '{"type":"Issue","webhookTimestamp":1}'
  ```
  Expected response: `401 stale` or `401 invalid signature`.

- [ ] **7. Test: org with no webhook secret returns 200**
  ```bash
  curl -X POST http://localhost:3000/api/webhooks/linear/org_NONEXISTENT \
    -H "Content-Type: application/json" \
    -d '{"type":"Issue","webhookTimestamp":1}'
  ```
  Expected: `200` (org not configured — silently accepted, no error).

- [ ] **8. Commit**
  ```bash
  git add src/app/api/webhooks/ src/lib/pusher-server.ts
  git commit -m "feat: Linear webhook handler — per-org HMAC verification, status mapping, Pusher broadcast"
  ```

---

## Playwright note
Webhook path is not E2E tested (requires a live Linear connection). The manual-status-update Pusher path — same broadcast code — *is* tested in Phase 12's realtime test.

---

- [ ] **Phase 8 complete** ✓