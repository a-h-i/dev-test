# Phase 9: Pusher Real-time Updates

> **Status:** - [ ] Complete

**Goal:** Add browser-side Pusher so the request list updates in place when a `request:created` or `request:status` event arrives — no page reload. Wire Pusher triggers into the submit server action (for multi-tab support). Add the connection status pill. Implement the Pusher auth endpoint.

**Prerequisite:** Phase 8 complete. `PUSHER_*` env vars set in `.env.local`.

---

## Pusher Setup (one-time)

- [ ] **A.** Sign up at pusher.com → Channels → Create app.
- [ ] **B.** Copy App ID, Key, Secret, Cluster into `.env.local` (`PUSHER_*` and `NEXT_PUBLIC_PUSHER_*` pairs).
- [ ] **C.** Confirm cluster region matches `PUSHER_CLUSTER` value (e.g., `eu`).

---

## Files Created / Modified

| Action | Path |
|---|---|
| Create | `src/lib/pusher-client.ts` |
| Create | `src/app/api/pusher/auth/route.ts` |
| Create | `src/components/realtime/use-org-channel.ts` |
| Create | `src/components/realtime/connection-pill.tsx` |
| Create | `src/components/requests/request-list-realtime.tsx` |
| Modify | `src/server/actions/requests.ts` — add Pusher trigger |
| Modify | `src/app/(app)/requests/page.tsx` — swap static grid for realtime component |

---

## Steps

- [ ] **1. Write `src/lib/pusher-client.ts`**
  ```ts
  "use client";
  import Pusher from "pusher-js";

  let _client: Pusher | null = null;

  export function getPusherClient(): Pusher {
    if (_client) return _client;
    const key     = process.env.NEXT_PUBLIC_PUSHER_KEY!;
    const cluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER!;
    if (!key || !cluster) throw new Error("NEXT_PUBLIC_PUSHER_* env vars are not set");
    _client = new Pusher(key, {
      cluster,
      forceTLS:     true,
      authEndpoint: "/api/pusher/auth",
    });
    return _client;
  }
  ```

- [ ] **2. Write `src/app/api/pusher/auth/route.ts`**
  ```ts
  import { NextRequest, NextResponse } from "next/server";
  import { auth, clerkClient } from "@clerk/nextjs/server";
  import { pusherServer } from "@/lib/pusher-server";

  export const runtime = "nodejs";
  export const dynamic = "force-dynamic";

  const ORG_CHANNEL_PREFIX = "private-org-";

  export async function POST(req: NextRequest) {
    const { userId, orgId } = await auth();
    if (!userId) return new NextResponse("unauthorized", { status: 401 });

    const formData   = await req.formData();
    const socketId   = formData.get("socket_id") as string | null;
    const channel    = formData.get("channel_name") as string | null;

    if (!socketId || !channel) {
      return new NextResponse("bad request", { status: 400 });
    }
    if (!channel.startsWith("private-")) {
      return new NextResponse("not a private channel", { status: 400 });
    }

    if (channel.startsWith(ORG_CHANNEL_PREFIX)) {
      const requestedOrgId = channel.slice(ORG_CHANNEL_PREFIX.length);

      // User's own org — allow.
      if (orgId === requestedOrgId) {
        const authResponse = pusherServer.authorizeChannel(socketId, channel);
        return NextResponse.json(authResponse);
      }

      // Super-admin — allow cross-org subscription.
      const client = await clerkClient();
      const user   = await client.users.getUser(userId);
      if (user.publicMetadata?.super_admin === true) {
        const authResponse = pusherServer.authorizeChannel(socketId, channel);
        return NextResponse.json(authResponse);
      }

      return new NextResponse("forbidden", { status: 403 });
    }

    // Default-deny for unknown private- prefixes.
    return new NextResponse("forbidden", { status: 403 });
  }
  ```

- [ ] **3. Write `src/components/realtime/use-org-channel.ts`**
  ```ts
  "use client";

  import { useEffect, useRef, useState } from "react";
  import { getPusherClient } from "@/lib/pusher-client";

  export type ConnectionStatus =
    | "connecting"
    | "connected"
    | "unavailable"
    | "reconnecting"
    | "failed";

  export type RequestCreatedEvent = {
    id:               string;
    title:            string;
    category:         string;
    status:           string;
    createdAt:        string;
    linearIdentifier: string | null;
  };

  export type RequestStatusEvent = {
    id:        string;
    status:    string;
    updatedAt: string;
  };

  export function useOrgChannel(
    orgId: string | null,
    handlers: {
      onCreated?: (e: RequestCreatedEvent) => void;
      onStatus?:  (e: RequestStatusEvent)  => void;
    },
  ) {
    const [status, setStatus] = useState<ConnectionStatus>("connecting");
    const handlersRef = useRef(handlers);
    handlersRef.current = handlers;

    useEffect(() => {
      if (!orgId) return;
      const pusher = getPusherClient();

      const onStateChange = ({ current }: { current: string }) => {
        if (current === "connected")                         setStatus("connected");
        else if (current === "unavailable")                  setStatus("unavailable");
        else if (current === "failed" || current === "disconnected") setStatus("failed");
        else if (current === "connecting") {
          setStatus(pusher.connection.state === "connected" ? "reconnecting" : "connecting");
        }
      };
      pusher.connection.bind("state_change", onStateChange);
      onStateChange({ current: pusher.connection.state });

      const channel = pusher.subscribe(`private-org-${orgId}`);

      const handleCreated = (e: RequestCreatedEvent) => handlersRef.current.onCreated?.(e);
      const handleStatus  = (e: RequestStatusEvent)  => handlersRef.current.onStatus?.(e);
      channel.bind("request:created", handleCreated);
      channel.bind("request:status",  handleStatus);

      return () => {
        channel.unbind("request:created", handleCreated);
        channel.unbind("request:status",  handleStatus);
        pusher.unsubscribe(`private-org-${orgId}`);
        pusher.connection.unbind("state_change", onStateChange);
      };
    }, [orgId]);

    return { status };
  }
  ```

- [ ] **4. Write `src/components/realtime/connection-pill.tsx`**
  ```tsx
  "use client";
  import type { ConnectionStatus } from "./use-org-channel";

  const config: Record<ConnectionStatus, { label: string; dot: string; pill: string }> = {
    connecting:   { label: "Connecting…",   dot: "bg-muted-foreground/60", pill: "bg-muted text-muted-foreground" },
    connected:    { label: "Live",          dot: "bg-emerald-500",          pill: "bg-emerald-50 text-emerald-700" },
    reconnecting: { label: "Reconnecting…", dot: "bg-amber-500",            pill: "bg-amber-50 text-amber-700" },
    unavailable:  { label: "Offline",       dot: "bg-amber-500",            pill: "bg-amber-50 text-amber-700" },
    failed:       { label: "Disconnected",  dot: "bg-rose-500",             pill: "bg-rose-50 text-rose-700" },
  };

  export function ConnectionPill({ status }: { status: ConnectionStatus }) {
    const { label, dot, pill } = config[status];
    return (
      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${pill}`}>
        <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
        {label}
      </span>
    );
  }
  ```

- [ ] **5. Write `src/components/requests/request-list-realtime.tsx`**
  ```tsx
  "use client";

  import { useState } from "react";
  import { useOrgChannel } from "@/components/realtime/use-org-channel";
  import { ConnectionPill } from "@/components/realtime/connection-pill";
  import { RequestGrid } from "./request-grid";
  import type { RequestCategory, RequestStatus } from "@prisma/client";

  type RequestRow = {
    id:               string;
    title:            string;
    category:         RequestCategory;
    description:      string;
    status:           RequestStatus;
    createdAt:        string;
    linearIdentifier: string | null;
  };

  export function RequestListRealtime({
    orgId,
    initial,
  }: {
    orgId:    string;
    initial:  RequestRow[];
  }) {
    const [requests, setRequests] = useState<RequestRow[]>(initial);

    const { status } = useOrgChannel(orgId, {
      onCreated: (e) => {
        setRequests((prev) => {
          if (prev.some((r) => r.id === e.id)) return prev; // dedupe
          return [
            {
              id:               e.id,
              title:            e.title,
              category:         e.category as RequestCategory,
              description:      "",
              status:           e.status as RequestStatus,
              createdAt:        e.createdAt,
              linearIdentifier: e.linearIdentifier,
            },
            ...prev,
          ];
        });
      },
      onStatus: (e) => {
        setRequests((prev) =>
          prev.map((r) =>
            r.id === e.id ? { ...r, status: e.status as RequestStatus } : r,
          ),
        );
      },
    });

    return (
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold">All Requests</h2>
          <ConnectionPill status={status} />
        </div>
        <RequestGrid requests={requests} />
      </div>
    );
  }
  ```

- [ ] **6. Update `src/server/actions/requests.ts`** — add Pusher trigger after DB write

  In `submitRequest`, after the Linear linkage block, add:
  ```ts
  import { pusherServer } from "@/lib/pusher-server";

  // After Linear block:
  await pusherServer.trigger(`private-org-${orgId}`, "request:created", {
    id:               created.id,
    title:            created.title,
    category:         created.category,
    status:           created.status,
    createdAt:        created.createdAt.toISOString(),
    linearIdentifier: null, // updated asynchronously by Linear
  });
  ```

  In `updateRequestStatus`, after `tenantRequests().updateStatus()`, add:
  ```ts
  const { orgId } = await requireOrg();
  await pusherServer.trigger(`private-org-${orgId}`, "request:status", {
    id:        requestId,
    status:    toStatus,
    updatedAt: new Date().toISOString(),
  });
  ```

- [ ] **7. Update `src/app/(app)/requests/page.tsx`** — use `RequestListRealtime` instead of `RequestGrid`
  ```tsx
  import { requireOrg } from "@/lib/auth";
  import { tenantRequests } from "@/lib/tenant";
  import { HeroBanner } from "@/components/requests/hero-banner";
  import { NewRequestTrigger } from "@/components/requests/new-request-trigger";
  import { RequestListRealtime } from "@/components/requests/request-list-realtime";

  export default async function RequestsPage() {
    const { orgId } = await requireOrg();
    const requests  = await tenantRequests(orgId).list();

    const serialized = requests.map((r) => ({
      id:               r.id,
      title:            r.title,
      category:         r.category,
      description:      r.description,
      status:           r.status,
      createdAt:        r.createdAt.toISOString(),
      linearIdentifier: r.linearIdentifier,
    }));

    return (
      <div className="px-6 py-8 max-w-7xl mx-auto">
        <HeroBanner />

        <section className="mb-8">
          <h2 className="text-base font-semibold mb-3">Create Request</h2>
          <NewRequestTrigger />
        </section>

        <section>
          <RequestListRealtime orgId={orgId} initial={serialized} />
        </section>
      </div>
    );
  }
  ```

- [ ] **8. Verify real-time works across two tabs**
  - Open `/requests` in Tab A (signed in as Acme member).
  - Open `/requests` in Tab B (same user, same org).
  - Submit a new request in Tab A.
  - **Without refreshing Tab B**, confirm the new card appears in ~1s.
  - Verify the connection pill shows "Live" in both tabs.

- [ ] **9. Verify tenant channel isolation**
  - Tab A: Acme member on `/requests`.
  - Tab B: Globex member on `/requests`.
  - Submit from Tab A → Tab B must NOT show the new card.

- [ ] **10. Verify disconnect/reconnect UI**
  - In Tab A, kill and restart the dev server.
  - Tab A's pill should cycle through "Reconnecting…" → "Live".
  - No page reload required.

- [ ] **11. Commit**
  ```bash
  git add src/lib/pusher-client.ts src/app/api/pusher/ \
          src/components/realtime/ \
          src/components/requests/request-list-realtime.tsx \
          src/server/actions/requests.ts \
          src/app/\(app\)/requests/page.tsx
  git commit -m "feat: Pusher realtime — org channel, auth endpoint, live request list, connection pill"
  ```

---

## Playwright note
The realtime two-tab test is written in Phase 12 (`realtime-status.spec.ts`) using two Playwright browser contexts.

---

- [ ] **Phase 9 complete** ✓