import { PrismaClient, RequestStatus, RequestCategory } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { LinearClient } from "@linear/sdk";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) throw new Error(`Missing required env var: ${key}`);
  return value;
}

const ACME_ORG_ID    = requireEnv("SEED_ACME_ORG_ID");
const GLOBEX_ORG_ID  = requireEnv("SEED_GLOBEX_ORG_ID");
const ACME_USER_ID   = requireEnv("SEED_ACME_USER_ID");
const GLOBEX_USER_ID = requireEnv("SEED_GLOBEX_USER_ID");
const ACME_LINEAR_API_KEY = process.env["SEED_ACME_LINEAR_API_KEY"];

async function resolveLinearTeamId(apiKey: string): Promise<string | null> {
  // Use env override if present, otherwise fetch first team from Linear API.
  const override = process.env["SEED_ACME_LINEAR_TEAM_ID"];
  if (override) return override;
  try {
    const client = new LinearClient({ apiKey });
    const teams = await client.teams();
    if (teams.nodes.length === 0) {
      console.warn("⚠  Linear API key is valid but the workspace has no teams.");
      return null;
    }
    const team = teams.nodes[0];
    console.log(`ℹ  Using Linear team: ${team.name} (${team.id})`);
    return team.id;
  } catch (err) {
    console.warn("⚠  Could not fetch Linear teams:", err);
    return null;
  }
}

async function main() {
  // Clear existing data
  await prisma.request.deleteMany({});
  await prisma.orgLinearConfig.deleteMany({});

  // Seed Linear config for Acme if an API key is provided
  if (ACME_LINEAR_API_KEY) {
    const teamId = await resolveLinearTeamId(ACME_LINEAR_API_KEY);
    if (teamId) {
      await prisma.orgLinearConfig.upsert({
        where:  { orgId: ACME_ORG_ID },
        create: {
          orgId:         ACME_ORG_ID,
          linearApiKey:  ACME_LINEAR_API_KEY,
          linearTeamId:  teamId,
        },
        update: {
          linearApiKey:  ACME_LINEAR_API_KEY,
          linearTeamId:  teamId,
        },
      });
      console.log("✓ Acme Linear config seeded");
    } else {
      console.log("⚠  Skipping Acme Linear config (no team resolved)");
    }
  } else {
    console.log("ℹ  SEED_ACME_LINEAR_API_KEY not set — skipping Linear config");
  }

  // Seed requests
  await prisma.request.createMany({
    data: [
      {
        orgId:         ACME_ORG_ID,
        submittedById: ACME_USER_ID,
        title:         "Onboarding flow audit",
        description:   "Walk through new tenant onboarding and flag friction.",
        category:      RequestCategory.QUESTION,
        status:        RequestStatus.PENDING,
      },
      {
        orgId:         ACME_ORG_ID,
        submittedById: ACME_USER_ID,
        title:         "Billing page 500 on annual plans",
        description:   "Invoice download returns 500 for annual plan users.",
        category:      RequestCategory.BUG,
        status:        RequestStatus.IN_PROGRESS,
      },
      {
        orgId:         GLOBEX_ORG_ID,
        submittedById: GLOBEX_USER_ID,
        title:         "SSO with Okta",
        description:   "We need SAML SSO. Okta metadata attached.",
        category:      RequestCategory.FEATURE,
        status:        RequestStatus.PENDING,
      },
    ],
  });

  console.log("✓ seed complete");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());