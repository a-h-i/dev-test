"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { RequestStatus, StatusEventSource } from "@/generated/prisma/client";
import { requireOrg } from "@/lib/auth";
import { tenantRequests } from "@/lib/tenant";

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

  const created = await tenantRequests(orgId).create({
    submittedById: userId,
    title:         parsed.data.title,
    description:   parsed.data.description,
    category:      parsed.data.category,
  });

  // Linear + Pusher wired in Phases 7 and 9.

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
  revalidatePath("/requests");
}