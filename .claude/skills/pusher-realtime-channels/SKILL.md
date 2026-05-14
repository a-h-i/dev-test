---
name: pusher-realtime-channels
description: Use this skill when wiring real-time updates with Pusher — the server-side `pusherServer.trigger(...)` calls, the `/api/pusher/auth` channel authorization endpoint, the browser-side subscription with reconnect/disconnect/error handling, the React hook that updates the request list in place, and the per-org private channel pattern. Load this whenever the task is "make the UI update without a reload" or anything touching Pusher.
---

# Pusher Realtime Channels

Real-time is the most visible feature in the brief — and the easiest place to fail visibly. The list page must update on its own when a webhook fires. No reload, no polling.

## The channel model

One private channel per organization:

```
private-org-{orgId}
```

Events on that channel:

| Event | Payload | Fired from |
|---|---|---|
| `request:created` | `{ id, title, category, status, createdAt, linearIdentifier }` | submit server action |
| `request:status` | `{ id, status, updatedAt }` | webhook handler, manual update server action |

**Why "private-" prefix:** Pusher treats any channel starting with `private-` as requiring server authorization before a client can subscribe. The auth endpoint is where we enforce "you can only subscribe to your own org's channel."

**Why "private-org-{orgId}" not "private-{orgId}":** Defensive readability. `private-org-org_2A...` is unambiguous; if we add other private channel families later (`private-user-`, `private-admin-`), they don't collide.

## Setup

```bash
pnpm add pusher pusher-js
```

Sign up at pusher.com → create a Channels app. Get App ID, Key, Secret, Cluster from the dashboard.

```bash
# .env
PUSHER_APP_ID=...
PUSHER_KEY=...
PUSHER_SECRET=...
PUSHER_CLUSTER=eu          # whichever cluster you picked
NEXT_PUBLIC_PUSHER_KEY=...        # same value as PUSHER_KEY
NEXT_PUBLIC_PUSHER_CLUSTER=eu     # same value as PUSHER_CLUSTER
```

The `NEXT_PUBLIC_` duplicates exist because the browser client needs them at build time. Pusher Key is *not* a secret (the auth secret is what protects channels); exposing the key is correct.

## Server-side Pusher

```ts
// src/lib/pusher-server.ts
import Pusher from "pusher";

let _server: Pusher | null = null;

export const pusherServer: Pusher = new Proxy({} as Pusher, {
  get(_t, prop) {
    if (!_server) {
      const { PUSHER_APP_ID, PUSHER_KEY, PUSHER_SECRET, PUSHER_CLUSTER } = process.env;
      if (!PUSHER_APP_ID || !PUSHER_KEY || !PUSHER_SECRET || !PUSHER_CLUSTER) {
        throw new Error("Pusher server env vars are not all set");
      }
      _server = new Pusher({
        appId: PUSHER_APP_ID,
        key: PUSHER_KEY,
        secret: PUSHER_SECRET,
        cluster: PUSHER_CLUSTER,
        useTLS: true,
      });
    }
    return Reflect.get(_server, prop);
  },
});
```

Lazy initialization via Proxy so the env check happens at first use, not at module import (which would break `pnpm build` if the env isn't loaded yet).

Usage:

```ts
await pusherServer.trigger(
  `private-org-${orgId}`,
  "request:status",
  { id, status },
);
```

`trigger` is awaitable. Don't fire-and-forget — if the trigger fails (e.g., Pusher quota), the function will throw and the user/admin sees the error rather than a silent miss.

## The auth endpoint

This is the gate. When a browser subscribes to `private-org-{orgId}`, Pusher's client posts to `/api/pusher/auth` with `socket_id` and `channel_name`. We verify the user's session, confirm their active org matches the channel, and return a signed auth response.

```ts
// src/app/api/pusher/auth/route.ts
import { NextRequest, NextResponse } from "next/server";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { pusherServer } from "@/lib/pusher-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ORG_CHANNEL_PREFIX = "private-org-";

export async function POST(req: NextRequest) {
  const { userId, orgId, sessionId } = await auth();
  if (!userId) return new NextResponse("unauthorized", { status: 401 });

  // Pusher's client posts form-urlencoded.
  const formData = await req.formData();
  const socketId = formData.get("socket_id");
  const channel = formData.get("channel_name");

  if (typeof socketId !== "string" || typeof channel !== "string") {
    return new NextResponse("bad request", { status: 400 });
  }

  // Only private- channels need auth.
  if (!channel.startsWith("private-")) {
    return new NextResponse("not a private channel", { status: 400 });
  }

  // Org channel: assert user's active org matches.
  if (channel.startsWith(ORG_CHANNEL_PREFIX)) {
    const requestedOrgId = channel.slice(ORG_CHANNEL_PREFIX.length);

    // Either the user's active org matches…
    if (orgId === requestedOrgId) {
      const authResponse = pusherServer.authorizeChannel(socketId, channel);
      return NextResponse.json(authResponse);
    }

    // …or they're a super-admin (cross-tenant subscribe is allowed).
    const client = await clerkClient();
    const user = await client.users.getUser(userId);
    if (user.publicMetadata?.super_admin === true) {
      const authResponse = pusherServer.authorizeChannel(socketId, channel);
      return NextResponse.json(authResponse);
    }

    return new NextResponse("forbidden", { status: 403 });
  }

  // Unknown private- prefix — deny by default.
  return new NextResponse("forbidden", { status: 403 });
}
```

Three security things to notice:
1. **The user's `orgId` from `auth()` is the source of truth.** The channel name in the form data is just a request — we check it matches.
2. **Default-deny** for unknown private channel prefixes. If a future feature adds a new `private-` channel, you must explicitly allow it here.
3. **Super-admin is the explicit cross-tenant exception.** Without this, super-admin's admin dashboard wouldn't get realtime updates for arbitrary orgs. This match is the only place super-admin bypasses tenant isolation in the realtime path.

## Browser-side Pusher

```ts
// src/lib/pusher-client.ts
"use client";
import Pusher from "pusher-js";

let _client: Pusher | null = null;

export function getPusherClient(): Pusher {
  if (_client) return _client;

  const key = process.env.NEXT_PUBLIC_PUSHER_KEY;
  const cluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER;
  if (!key || !cluster) throw new Error("NEXT_PUBLIC_PUSHER_* env vars are not set");

  _client = new Pusher(key, {
    cluster,
    forceTLS: true,
    authEndpoint: "/api/pusher/auth",
    // Pusher posts form-urlencoded by default — leave it.
  });

  // Surface connection state for UI (handled by hook below).
  return _client;
}
```

## React hook for the request list

```tsx
// src/components/realtime/use-org-channel.ts
"use client";

import { useEffect, useRef, useState } from "react";
import type { Channel } from "pusher-js";
import { getPusherClient } from "@/lib/pusher-client";

export type ConnectionStatus =
  | "connecting"
  | "connected"
  | "unavailable"
  | "reconnecting"
  | "failed";

type RequestCreatedEvent = {
  id: string;
  title: string;
  category: string;
  status: string;
  createdAt: string;
  linearIdentifier: string | null;
};

type RequestStatusEvent = {
  id: string;
  status: string;
  updatedAt: string;
};

export function useOrgChannel(
  orgId: string | null,
  handlers: {
    onCreated?: (e: RequestCreatedEvent) => void;
    onStatus?: (e: RequestStatusEvent) => void;
  },
) {
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!orgId) return;
    const pusher = getPusherClient();

    const onState = (state: { current: string }) => {
      // pusher-js states: "initialized" | "connecting" | "connected" |
      //   "unavailable" | "failed" | "disconnected"
      switch (state.current) {
        case "connected":
          setStatus("connected");
          break;
        case "unavailable":
          setStatus("unavailable");
          break;
        case "connecting":
          setStatus(pusher.connection.state === "connected" ? "reconnecting" : "connecting");
          break;
        case "failed":
        case "disconnected":
          setStatus("failed");
          break;
      }
    };
    pusher.connection.bind("state_change", onState);
    onState({ current: pusher.connection.state });

    const channel: Channel = pusher.subscribe(`private-org-${orgId}`);

    const onCreated = (e: RequestCreatedEvent) => handlersRef.current.onCreated?.(e);
    const onStatus = (e: RequestStatusEvent) => handlersRef.current.onStatus?.(e);

    channel.bind("request:created", onCreated);
    channel.bind("request:status", onStatus);

    return () => {
      channel.unbind("request:created", onCreated);
      channel.unbind("request:status", onStatus);
      pusher.unsubscribe(`private-org-${orgId}`);
      pusher.connection.unbind("state_change", onState);
    };
  }, [orgId]);

  return { status };
}
```

The `handlersRef` pattern keeps the effect from re-subscribing every render when the parent passes inline handler functions.

## Wiring it into the request list

```tsx
// src/components/requests/request-list-realtime.tsx
"use client";

import { useState } from "react";
import { useOrgChannel } from "@/components/realtime/use-org-channel";
import { ConnectionPill } from "@/components/realtime/connection-pill";
import { RequestRow } from "./request-row";

type Request = {
  id: string;
  title: string;
  category: string;
  status: string;
  createdAt: string;
  linearIdentifier: string | null;
};

export function RequestListRealtime({
  orgId,
  initial,
}: {
  orgId: string;
  initial: Request[];
}) {
  const [requests, setRequests] = useState(initial);

  const { status } = useOrgChannel(orgId, {
    onCreated: (e) => {
      setRequests((prev) => {
        if (prev.some((r) => r.id === e.id)) return prev; // dedupe
        return [{ ...e }, ...prev];
      });
    },
    onStatus: (e) => {
      setRequests((prev) =>
        prev.map((r) => (r.id === e.id ? { ...r, status: e.status } : r)),
      );
    },
  });

  return (
    <div>
      <div className="flex items-center justify-between p-4">
        <h1 className="text-lg font-semibold">Requests</h1>
        <ConnectionPill status={status} />
      </div>
      <ul className="divide-y">
        {requests.map((r) => (
          <RequestRow key={r.id} request={r} />
        ))}
      </ul>
    </div>
  );
}
```

The server component fetches the initial list (so first paint is fully populated), then hands it to this client component which keeps it live:

```tsx
// src/app/(app)/requests/page.tsx
import { requireOrg } from "@/lib/auth";
import { tenantRequests } from "@/lib/tenant";
import { RequestListRealtime } from "@/components/requests/request-list-realtime";

export default async function RequestsPage() {
  const { orgId } = await requireOrg();
  const initial = await tenantRequests(orgId).list();
  return (
    <RequestListRealtime
      orgId={orgId}
      initial={initial.map((r) => ({
        id: r.id,
        title: r.title,
        category: r.category,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
        linearIdentifier: r.linearIdentifier,
      }))}
    />
  );
}
```

## Connection state UI

```tsx
// src/components/realtime/connection-pill.tsx
"use client";
import type { ConnectionStatus } from "./use-org-channel";

const labels: Record<ConnectionStatus, { text: string; className: string }> = {
  connecting:    { text: "Connecting…",   className: "bg-muted text-muted-foreground" },
  connected:     { text: "Live",          className: "bg-emerald-100 text-emerald-900" },
  reconnecting:  { text: "Reconnecting…", className: "bg-amber-100 text-amber-900" },
  unavailable:   { text: "Offline",       className: "bg-amber-100 text-amber-900" },
  failed:        { text: "Disconnected",  className: "bg-rose-100 text-rose-900" },
};

export function ConnectionPill({ status }: { status: ConnectionStatus }) {
  const { text, className } = labels[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs ${className}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${status === "connected" ? "bg-emerald-500" : "bg-current opacity-60"}`} />
      {text}
    </span>
  );
}
```

The brief explicitly asks for "handle disconnects, reconnects, error states." Showing the user the connection state is part of meeting that requirement. Pusher's client auto-reconnects with backoff; we just have to surface it.

## Admin dashboard subscription

For the admin dashboard, the super-admin needs to receive events for whichever org is currently being filtered/impersonated. Use the same hook with the impersonated org ID, or — simpler — subscribe to multiple per-org channels:

```tsx
// src/components/realtime/use-admin-channels.ts
"use client";
import { useEffect } from "react";
import { getPusherClient } from "@/lib/pusher-client";

export function useAdminChannels(
  orgIds: string[],
  onEvent: (event: { type: "created" | "status"; orgId: string; data: any }) => void,
) {
  useEffect(() => {
    const pusher = getPusherClient();
    const channels = orgIds.map((id) => {
      const channel = pusher.subscribe(`private-org-${id}`);
      channel.bind("request:created", (data: any) =>
        onEvent({ type: "created", orgId: id, data }),
      );
      channel.bind("request:status", (data: any) =>
        onEvent({ type: "status", orgId: id, data }),
      );
      return channel;
    });
    return () => {
      for (const id of orgIds) {
        const channel = pusher.channel(`private-org-${id}`);
        if (channel) channel.unbind_all();
        pusher.unsubscribe(`private-org-${id}`);
      }
    };
  }, [orgIds.join(",")]);
}
```

Each channel still goes through the auth endpoint, where super-admin gets allowed past the tenant check.

## Common mistakes

- **Public channel instead of `private-`** — anyone subscribing to `org-${orgId}` gets the events. Always `private-` prefix.
- **No auth endpoint** — Pusher rejects subscribes with a 403, the page silently never updates.
- **Auth endpoint trusts the channel name's `orgId`** — it must compare against the session's `orgId`, not return `authorizeChannel` for whatever was asked.
- **`onSubmit` and React state but no Pusher** — first submission "works" via local state, second tab never sees it. The brief tests this explicitly.
- **Subscribing in a server component** — Pusher is browser-only. The client component pattern above is required.
- **Re-subscribing on every render** — caused by passing inline handlers and depending on them in `useEffect`. Use the `handlersRef` pattern.
- **Forgetting cleanup** — `useEffect` cleanup must `unsubscribe` and `unbind`, otherwise navigating between pages stacks up subscriptions.
- **Missing connection-state UI** — brief explicitly asks for this. A small pill is enough.
- **`pusherServer.trigger` not awaited** — if it throws, the error is uncaught and Vercel/Sentry will surface it as an unhandled rejection. Always `await`.
- **Using the same `Pusher` browser instance after sign-out** — when a user signs out and a different user signs in, the cached client may still hold the previous user's auth context. Disconnect on sign-out: `pusher.disconnect(); _client = null;`. Hook into Clerk's `signOut` if you see this issue.
