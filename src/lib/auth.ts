import { auth, clerkClient } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

export class AuthError extends Error {
  constructor(message: string, public statusCode: number = 401) {
    super(message);
  }
}

export async function requireUser() {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");
  return { userId };
}

export async function requireOrg() {
  const { userId, orgId, orgRole } = await auth();
  if (!userId) redirect("/sign-in");
  if (!orgId) redirect("/select-org");
  return { userId, orgId, orgRole: orgRole ?? "org:member" };
}

export async function requireOrgAdmin() {
  const ctx = await requireOrg();
  if (ctx.orgRole !== "org:admin") {
    throw new AuthError("Admin role required", 403);
  }
  return ctx;
}

export async function requireSuperAdmin() {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");
  const client = await clerkClient();
  const user = await client.users.getUser(userId);
  if (user.publicMetadata?.super_admin !== true) {
    throw new AuthError("Super-admin required", 403);
  }
  return { userId };
}

export async function isSuperAdmin(): Promise<boolean> {
  const { userId } = await auth();
  if (!userId) return false;
  const client = await clerkClient();
  const user = await client.users.getUser(userId);
  return user.publicMetadata?.super_admin === true;
}
