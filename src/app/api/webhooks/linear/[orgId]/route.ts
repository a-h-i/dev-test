import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { StatusEventSource } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { getOrgLinearConfig } from "@/lib/org-linear-config";
import { tenantRequests } from "@/lib/tenant";
import { mapLinearStateToStatus } from "@/lib/linear-status";
import { pusherServer } from "@/lib/pusher-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const REPLAY_WINDOW_MS = 60_000;

function verifySignature(rawBody: string, signature: string, secret: string): boolean {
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

  // 1. Look up this org's config. No secret → 200 silently (org not configured yet).
  const config = await getOrgLinearConfig(orgId);
  if (!config?.linearWebhookSecret) {
    return new NextResponse(null, { status: 200 });
  }

  // 2. Read raw body BEFORE any parsing — Linear signs the exact bytes.
  const rawBody   = await req.text();
  const signature = req.headers.get("linear-signature") ?? "";

  if (!signature) {
    return new NextResponse("missing signature", { status: 401 });
  }

  if (!verifySignature(rawBody, signature, config.linearWebhookSecret)) {
    console.warn("[linear-webhook] signature verification failed for org", orgId);
    return new NextResponse("invalid signature", { status: 401 });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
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

  // 5. Look up local Request by linearIssueId, scoped to this org.
  const linearIssueId = payload.data?.id as string | undefined;
  if (!linearIssueId) return new NextResponse(null, { status: 200 });

  const localRequest = await prisma.request.findFirst({
    where: { linearIssueId, orgId },
  });
  if (!localRequest) {
    // Issue we don't track (or wrong org). Return 200 so Linear doesn't retry.
    return new NextResponse(null, { status: 200 });
  }

  // 6. Map action → status change.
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

    // Idempotency: skip if status hasn't changed.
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