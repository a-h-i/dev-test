import { PrismaClient, RequestStatus, RequestCategory } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) throw new Error(`Missing required env var: ${key}`);
  return value;
}

const ACME_ORG_ID = requireEnv("SEED_ACME_ORG_ID");
const GLOBEX_ORG_ID = requireEnv("SEED_GLOBEX_ORG_ID");
const ACME_USER_ID = requireEnv("SEED_ACME_USER_ID");
const GLOBEX_USER_ID = requireEnv("SEED_GLOBEX_USER_ID");

async function main() {
  await prisma.request.deleteMany({});
  await prisma.request.createMany({
    data: [
      {
        orgId: ACME_ORG_ID,
        submittedById: ACME_USER_ID,
        title: "Onboarding flow audit",
        description: "Walk through new tenant onboarding and flag friction.",
        category: RequestCategory.QUESTION,
        status: RequestStatus.PENDING,
      },
      {
        orgId: ACME_ORG_ID,
        submittedById: ACME_USER_ID,
        title: "Billing page 500 on annual plans",
        description: "Invoice download returns 500 for annual plan users.",
        category: RequestCategory.BUG,
        status: RequestStatus.IN_PROGRESS,
      },
      {
        orgId: GLOBEX_ORG_ID,
        submittedById: GLOBEX_USER_ID,
        title: "SSO with Okta",
        description: "We need SAML SSO. Okta metadata attached.",
        category: RequestCategory.FEATURE,
        status: RequestStatus.PENDING,
      },
    ],
  });
  console.log("✓ seed complete");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());