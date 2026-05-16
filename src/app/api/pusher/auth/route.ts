import { NextRequest, NextResponse } from "next/server";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { pusherServer } from "@/lib/pusher-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ORG_CHANNEL_PREFIX = "private-org-";

export async function POST(req: NextRequest) {
  const { userId, orgId } = await auth();
  if (!userId) return new NextResponse("unauthorized", { status: 401 });

  const formData = await req.formData();
  const socketId = formData.get("socket_id");
  const channel  = formData.get("channel_name");

  if (typeof socketId !== "string" || typeof channel !== "string") {
    return new NextResponse("bad request", { status: 400 });
  }

  if (!channel.startsWith("private-")) {
    return new NextResponse("not a private channel", { status: 400 });
  }

  if (channel.startsWith(ORG_CHANNEL_PREFIX)) {
    const requestedOrgId = channel.slice(ORG_CHANNEL_PREFIX.length);

    if (orgId === requestedOrgId) {
      const authResponse = pusherServer.authorizeChannel(socketId, channel);
      return NextResponse.json(authResponse);
    }

    // Super-admin can subscribe to any org's channel (for admin dashboard).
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
