import { prisma } from "./db";
// OrgLinearConfig type is defined below matching the Prisma model

export type OrgLinearConfig = {
  orgId: string;
  linearApiKey: string;
  linearTeamId: string;
  linearWebhookSecret: string | null;
};

export async function getOrgLinearConfig(
  orgId: string,
): Promise<OrgLinearConfig | null> {
  return prisma.orgLinearConfig.findUnique({ where: { orgId } });
}

/** Upsert API key + team. Both are required together. */
export async function saveOrgLinearApiConfig(
  orgId: string,
  data: { linearApiKey: string; linearTeamId: string },
) {
  return prisma.orgLinearConfig.upsert({
    where: { orgId },
    create: { orgId, ...data },
    update: data,
  });
}

/** Update only the webhook secret — config row must already exist. */
export async function saveOrgLinearWebhookSecret(
  orgId: string,
  linearWebhookSecret: string,
) {
  return prisma.orgLinearConfig.update({
    where: { orgId },
    data: { linearWebhookSecret },
  });
}