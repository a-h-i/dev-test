import { defineConfig } from "prisma/config";

// Load .env.local (Next.js convention) so Prisma CLI picks up DATABASE_URL
try { process.loadEnvFile(".env.local"); } catch { /* file missing in CI */ }

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx --env-file=.env.local prisma/seed.ts",
  },
  datasource: {
    url: process.env["DATABASE_URL"],
  },
});
