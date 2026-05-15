import { prisma } from "./db";
import { Prisma, RequestStatus, StatusEventSource } from "../generated/prisma/client";

export const tenantRequests = (orgId: string) => ({
  list: (args?: { status?: RequestStatus; take?: number; skip?: number }) =>
    prisma.request.findMany({
      where: {
        orgId,
        ...(args?.status ? { status: args.status } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: args?.take ?? 50,
      skip: args?.skip ?? 0,
      include: {
        statusEvents: { orderBy: { createdAt: "desc" }, take: 5 },
      },
    }),

  byId: (id: string) =>
    prisma.request.findFirst({
      where: { id, orgId },
      include: { statusEvents: { orderBy: { createdAt: "desc" } } },
    }),

  create: (data: Omit<Prisma.RequestUncheckedCreateInput, "orgId">) =>
    prisma.request.create({ data: { ...data, orgId } }),

  updateLinearLinkage: (
    id: string,
    meta: { id: string; identifier: string },
  ) =>
    prisma.request.update({
      where: { id },
      data: { linearIssueId: meta.id, linearIdentifier: meta.identifier },
    }),

  updateStatus: async (
    id: string,
    toStatus: RequestStatus,
    source: StatusEventSource,
    actorUserId?: string,
  ) => {
    return prisma.$transaction(async (tx) => {
      const current = await tx.request.findFirst({ where: { id, orgId } });
      if (!current) throw new Error("Request not found in this org");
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
          source,
          actorUserId,
        },
      });
      return updated;
    });
  },
});