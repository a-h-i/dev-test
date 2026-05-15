import { cookies } from "next/headers";
import { requireSuperAdmin } from "./auth";

const COOKIE = "viewing_org_id";

export async function startImpersonation(orgId: string) {
  await requireSuperAdmin();
  const jar = await cookies();
  jar.set(COOKIE, orgId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60,
    path: "/",
  });
}

export async function stopImpersonation() {
  const jar = await cookies();
  jar.delete(COOKIE);
}

export async function getImpersonatedOrgId(): Promise<string | null> {
  const jar = await cookies();
  return jar.get(COOKIE)?.value ?? null;
}
