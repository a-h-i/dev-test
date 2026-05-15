"use server";

import { startImpersonation, stopImpersonation } from "@/lib/impersonation";
import { revalidatePath } from "next/cache";

export async function startImpersonationAction(orgId: string) {
  await startImpersonation(orgId);
  revalidatePath("/admin");
}

export async function stopImpersonationAction() {
  await stopImpersonation();
  revalidatePath("/admin");
}
