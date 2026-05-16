"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { RequestStatus, StatusEventSource } from "@/generated/prisma/client";
import { requireOrg, requireSuperAdmin } from "@/lib/auth";
import { tenantRequests } from "@/lib/tenant";
import { createLinearIssue } from "@/lib/linear";
import { pusherServer } from "@/lib/pusher-server";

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
  } catch (err) {
    // Actual SDK / network error — log, don't fail the user's submission.
    console.error("[submitRequest] Linear createIssue failed:", err);
  }

  await pusherServer.trigger(`private-org-${orgId}`, "request:created", {
    id:               created.id,
    title:            created.title,
    category:         created.category,
    status:           created.status,
    createdAt:        created.createdAt.toISOString(),
    linearIdentifier: null,
  });

  revalidatePath("/requests");
  return { status: "success", id: created.id };
}

export async function updateRequestStatus(
  requestId: string,
  toStatus: RequestStatus,
) {
  const { userId, orgId } = await requireOrg();
  await tenantRequests(orgId).updateStatus(
    requestId, toStatus, StatusEventSource.manual, userId,
  );
  await pusherServer.trigger(`private-org-${orgId}`, "request:status", {
    id:        requestId,
    status:    toStatus,
    updatedAt: new Date().toISOString(),
  });
  revalidatePath("/requests");
}

export async function updateAnyRequestStatus(
  requestId: string,
  toStatus: RequestStatus,
) {
  const { userId } = await requireSuperAdmin();
  const { allTenantsRequests } = await import("@/lib/admin");
  await allTenantsRequests.updateStatus(requestId, toStatus, userId);
  const req = await allTenantsRequests.byId(requestId);
  if (req) {
    await pusherServer.trigger(`private-org-${req.orgId}`, "request:status", {
      id:        requestId,
      status:    toStatus,
      updatedAt: new Date().toISOString(),
    });
  }
  revalidatePath("/admin");
}