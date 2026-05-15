import { prisma } from "./db";
import { RequestStatus, StatusEventSource } from "../generated/prisma/client";

/** Cross-tenant reads. ONLY callable from paths that have gone through requireSuperAdmin(). */
export const allTenantsRequests = {
  list: (args?: { orgId?: string; take?: number; skip?: number }) =>
    prisma.request.findMany({
      where: args?.orgId ? { orgId: args.orgId } : undefined,
      orderBy: { createdAt: "desc" },
      take: args?.take ?? 100,
      skip: args?.skip ?? 0,
      include: { statusEvents: { orderBy: { createdAt: "desc" }, take: 5 } },
    }),

  byId: (id: string) =>
    prisma.request.findUnique({
      where: { id },
      include: { statusEvents: { orderBy: { createdAt: "desc" } } },
    }),

  updateStatus: async (
    id: string,
    toStatus: RequestStatus,
    actorUserId: string,
  ) => {
    return prisma.$transaction(async (tx) => {
      const current = await tx.request.findUnique({ where: { id } });
      if (!current) throw new Error("Request not found");
      if (current.status === toStatus) return current;

      const updated = await tx.request.update({
        where: { id },
        data: { status: toStatus },
      });
      await tx.statusEvent.create({
        data: {
          requestId: id,
          fromStatus: current.status,
          toStatus,
          source: StatusEventSource.manual,
          actorUserId,
        },
      });
      return updated;
    });
  },
};