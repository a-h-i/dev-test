# Phase 8: Linear Webhook Handler

> **Status:** - [ ] Complete

**Goal:** Receive Linear status-change events at `POST /api/webhooks/linear`, verify the HMAC-SHA256 signature, enforce a 60-second replay window, map the Linear state type to our `RequestStatus` enum, update the DB, and broadcast a Pusher event to the correct org's private channel. (Pusher server client is set up in this phase; the browser-side subscription comes in Phase 9.)

**Prerequisite:** Phase 7 complete. `LINEAR_WEBHOOK_SECRET` set in `.env.local`. ngrok running for local tests.

---

## Files Created / Modified

| Action | Path |
|---|---|
| Create | `src/app/api/webhooks/linear/route.ts` |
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

- [ ] **2. Write `src/app/api/webhooks/linear/route.ts`**
  ```ts
  import { NextRequest, NextResponse } from "next/server";
  import crypto from "node:crypto";
  import { prisma } from "@/lib/db";
  import { tenantRequests } from "@/lib/tenant";
  import { mapLinearStateToStatus } from "@/lib/linear-status";
  import { pusherServer } from "@/lib/pusher-server";

  export const runtime = "nodejs";
  export const dynamic = "force-dynamic";

  const REPLAY_WINDOW_MS = 60_000;

  function verifySignature(rawBody: string, signature: string): boolean {
    const secret = process.env.LINEAR_WEBHOOK_SECRET;
    if (!secret) return false;
    const expected = crypto
      .createHmac("sha256", secret)
      .update(rawBody)
      .digest("hex");
    return crypto.timingSafeEqual(
      Buffer.from(expected, "hex"),
      Buffer.from(signature, "hex"),
    );
  }

  export async function POST(req: NextRequest) {
    // 1. Raw body — MUST read as text before any parsing; Linear signs the exact bytes.
    const rawBody  = await req.text();
    const signature = req.headers.get("linear-signature") ?? "";

    if (!signature) {
      return new NextResponse("missing signature", { status: 401 });
    }

    if (!verifySignature(rawBody, signature)) {
      console.warn("[linear-webhook] signature verification failed");
      return new NextResponse("invalid signature", { status: 401 });
    }

    let payload: any;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return new NextResponse("invalid JSON", { status: 400 });
    }

    // 2. Replay window.
    const ts = Number(payload.webhookTimestamp);
    if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > REPLAY_WINDOW_MS) {
      console.warn("[linear-webhook] stale timestamp", ts);
      return new NextResponse("stale", { status: 401 });
    }

    // 3. Only handle Issue events.
    if (payload.type !== "Issue") {
      return new NextResponse(null, { status: 200 });
    }

    // 4. Look up our local Request by linearIssueId.
    const linearIssueId = payload.data?.id as string | undefined;
    if (!linearIssueId) return new NextResponse(null, { status: 200 });

    const localRequest = await prisma.request.findUnique({
      where: { linearIssueId },
    });
    if (!localRequest) {
      // Issue we don't track — return 200 so Linear doesn't retry.
      return new NextResponse(null, { status: 200 });
    }

    // 5. Map action to status change.
    if (payload.action === "remove") {
      await tenantRequests(localRequest.orgId).updateStatus(
        localRequest.id, "CANCELLED", "linear-webhook",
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
        localRequest.id, newStatus, "linear-webhook",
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

- [ ] **3. Confirm `/api/webhooks/linear` is in the public route list**

  Verify `src/proxy.ts` already has:
  ```ts
  "/api/webhooks/(.*)",
  ```
  in `isPublicRoute`. If not, add it now.

- [ ] **4. Set up ngrok for local webhook testing**
  ```bash
  ngrok http 3000
  ```
  Copy the `https://*.ngrok-free.app` URL.
  In Linear → Settings → API → Webhooks → update the webhook URL to `https://*.ngrok-free.app/api/webhooks/linear`.

- [ ] **5. Verify the webhook end-to-end**
  - Start the dev server: `pnpm dev`
  - Submit a new request (so it has a `linearIssueId`).
  - In Linear, move the corresponding issue to "In Progress" state.
  - Watch the terminal — expect `[query] UPDATE "Request" ...`.
  - Reload `/requests` in the browser — the card should now show the "In Progress" badge.
  - *(Real-time update without reload comes in Phase 9.)*

- [ ] **6. Test replay rejection**
  Send a curl with an old timestamp:
  ```bash
  curl -X POST http://localhost:3000/api/webhooks/linear \
    -H "Content-Type: application/json" \
    -H "linear-signature: deadbeef" \
    -d '{"type":"Issue","webhookTimestamp":1}'
  ```
  Expected response: `401 stale` or `401 invalid signature`.

- [ ] **7. Commit**
  ```bash
  git add src/app/api/webhooks/ src/lib/pusher-server.ts
  git commit -m "feat: Linear webhook handler — HMAC verification, status mapping, Pusher broadcast"
  ```

---

## Playwright note
Webhook path is not E2E tested (requires a live Linear connection). The manual-status-update Pusher path — same broadcast code — *is* tested in Phase 12's realtime test.

---

- [ ] **Phase 8 complete** ✓