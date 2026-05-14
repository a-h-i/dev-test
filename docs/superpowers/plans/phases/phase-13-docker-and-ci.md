# Phase 13: Docker & GitHub Actions CI

> **Status:** - [ ] Complete

**Goal:** Add a multi-stage Dockerfile + docker-compose for local Postgres dev, and a GitHub Actions workflow that boots Postgres, runs `prisma migrate deploy`, builds the app, and runs the Playwright E2E suite. Both are bonus items in the brief (+1 and +2 respectively).

**Prerequisite:** Phase 12 complete.

---

## Files Created / Modified

| Action | Path |
|---|---|
| Create | `docker/Dockerfile` |
| Create | `docker/docker-compose.yml` |
| Create | `.github/workflows/ci.yml` |
| Modify | `.dockerignore` |

---

## Steps

- [ ] **1. Write `.dockerignore`**
  ```
  node_modules
  .next
  .env
  .env.local
  .env.test
  prisma/migrations
  tests/
  docker/
  .git
  .gitignore
  README.md
  ```

- [ ] **2. Write `docker/Dockerfile`** (multi-stage: deps → builder → runner)
  ```dockerfile
  # ── Stage 1: Install dependencies ─────────────────────────────────────────────
  FROM node:22-alpine AS deps
  RUN corepack enable && corepack prepare pnpm@latest --activate
  WORKDIR /app
  COPY package.json pnpm-lock.yaml ./
  RUN pnpm install --frozen-lockfile

  # ── Stage 2: Build ─────────────────────────────────────────────────────────────
  FROM node:22-alpine AS builder
  RUN corepack enable && corepack prepare pnpm@latest --activate
  WORKDIR /app
  COPY --from=deps /app/node_modules ./node_modules
  COPY . .
  # Generates Prisma client, runs migrations, builds Next.js
  ARG DATABASE_URL
  ENV DATABASE_URL=${DATABASE_URL}
  RUN pnpm prisma generate
  RUN pnpm next build

  # ── Stage 3: Production runner ─────────────────────────────────────────────────
  FROM node:22-alpine AS runner
  WORKDIR /app
  ENV NODE_ENV=production
  # Only copy what the production server needs
  COPY --from=builder /app/.next/standalone ./
  COPY --from=builder /app/.next/static ./.next/static
  COPY --from=builder /app/public ./public
  COPY --from=builder /app/prisma ./prisma
  COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma

  EXPOSE 3000
  CMD ["node", "server.js"]
  ```

  Enable `standalone` output in `next.config.ts`:
  ```ts
  const nextConfig: NextConfig = {
    output: "standalone",
  };
  ```

- [ ] **3. Write `docker/docker-compose.yml`**
  ```yaml
  version: "3.9"

  services:
    postgres:
      image: postgres:16-alpine
      environment:
        POSTGRES_USER:     postgres
        POSTGRES_PASSWORD: postgres
        POSTGRES_DB:       requesthub
      ports:
        - "5432:5432"
      volumes:
        - pgdata:/var/lib/postgresql/data
      healthcheck:
        test: ["CMD-SHELL", "pg_isready -U postgres"]
        interval: 5s
        timeout: 5s
        retries: 5

    app:
      build:
        context: ..
        dockerfile: docker/Dockerfile
        args:
          DATABASE_URL: postgresql://postgres:postgres@postgres:5432/requesthub
      ports:
        - "3000:3000"
      environment:
        DATABASE_URL:                     postgresql://postgres:postgres@postgres:5432/requesthub
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: ${NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY}
        CLERK_SECRET_KEY:                 ${CLERK_SECRET_KEY}
        LINEAR_API_KEY:                   ${LINEAR_API_KEY}
        LINEAR_TEAM_ID:                   ${LINEAR_TEAM_ID}
        LINEAR_WEBHOOK_SECRET:            ${LINEAR_WEBHOOK_SECRET}
        PUSHER_APP_ID:                    ${PUSHER_APP_ID}
        PUSHER_KEY:                       ${PUSHER_KEY}
        PUSHER_SECRET:                    ${PUSHER_SECRET}
        PUSHER_CLUSTER:                   ${PUSHER_CLUSTER}
        NEXT_PUBLIC_PUSHER_KEY:           ${PUSHER_KEY}
        NEXT_PUBLIC_PUSHER_CLUSTER:       ${PUSHER_CLUSTER}
        NEXT_PUBLIC_APP_URL:              http://localhost:3000
      depends_on:
        postgres:
          condition: service_healthy
      command: >
        sh -c "
          node_modules/.bin/prisma migrate deploy &&
          node server.js
        "

  volumes:
    pgdata:
  ```

- [ ] **4. Test Docker locally**
  ```bash
  # From repo root
  docker compose -f docker/docker-compose.yml up --build
  ```
  Expected: Postgres starts, migrations run, app starts at `http://localhost:3000`.

- [ ] **5. Write `.github/workflows/ci.yml`**
  ```yaml
  name: CI

  on:
    push:
      branches: [main]
    pull_request:
      branches: [main]

  jobs:
    e2e:
      runs-on: ubuntu-latest

      services:
        postgres:
          image: postgres:16
          env:
            POSTGRES_PASSWORD: postgres
            POSTGRES_DB:       requesthub_test
          ports: ["5432:5432"]
          options: >-
            --health-cmd pg_isready
            --health-interval 10s
            --health-timeout 5s
            --health-retries 5

      env:
        DATABASE_URL:                     postgresql://postgres:postgres@localhost:5432/requesthub_test
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: ${{ secrets.CLERK_PUBLISHABLE_KEY }}
        CLERK_SECRET_KEY:                 ${{ secrets.CLERK_SECRET_KEY }}
        LINEAR_API_KEY:                   ${{ secrets.LINEAR_API_KEY }}
        LINEAR_TEAM_ID:                   ${{ secrets.LINEAR_TEAM_ID }}
        LINEAR_WEBHOOK_SECRET:            ${{ secrets.LINEAR_WEBHOOK_SECRET }}
        PUSHER_APP_ID:                    ${{ secrets.PUSHER_APP_ID }}
        PUSHER_KEY:                       ${{ secrets.PUSHER_KEY }}
        PUSHER_SECRET:                    ${{ secrets.PUSHER_SECRET }}
        PUSHER_CLUSTER:                   ${{ secrets.PUSHER_CLUSTER }}
        NEXT_PUBLIC_PUSHER_KEY:           ${{ secrets.PUSHER_KEY }}
        NEXT_PUBLIC_PUSHER_CLUSTER:       ${{ secrets.PUSHER_CLUSTER }}
        NEXT_PUBLIC_APP_URL:              http://localhost:3000
        CLERK_E2E_ACME_EMAIL:             ${{ secrets.CLERK_E2E_ACME_EMAIL }}
        CLERK_E2E_ACME_PASSWORD:          ${{ secrets.CLERK_E2E_ACME_PASSWORD }}
        CLERK_E2E_ACME_ORG_ID:            ${{ secrets.CLERK_E2E_ACME_ORG_ID }}
        CLERK_E2E_GLOBEX_EMAIL:           ${{ secrets.CLERK_E2E_GLOBEX_EMAIL }}
        CLERK_E2E_GLOBEX_PASSWORD:        ${{ secrets.CLERK_E2E_GLOBEX_PASSWORD }}
        CLERK_E2E_GLOBEX_ORG_ID:         ${{ secrets.CLERK_E2E_GLOBEX_ORG_ID }}
        CLERK_E2E_SUPER_EMAIL:            ${{ secrets.CLERK_E2E_SUPER_EMAIL }}
        CLERK_E2E_SUPER_PASSWORD:         ${{ secrets.CLERK_E2E_SUPER_PASSWORD }}

      steps:
        - uses: actions/checkout@v4

        - uses: pnpm/action-setup@v4
          with: { version: 9 }

        - uses: actions/setup-node@v4
          with:
            node-version: 22
            cache: pnpm

        - run: pnpm install --frozen-lockfile

        - run: pnpm prisma generate

        - run: pnpm prisma migrate deploy

        - run: pnpm exec playwright install --with-deps chromium

        - run: pnpm build

        - name: Start app
          run: pnpm start &

        - name: Wait for app
          run: npx wait-on http://localhost:3000 --timeout 60000

        - name: Run E2E tests
          run: pnpm exec playwright test
          env:
            PLAYWRIGHT_BASE_URL: http://localhost:3000

        - name: Upload Playwright report
          if: failure()
          uses: actions/upload-artifact@v4
          with:
            name: playwright-report
            path: playwright-report/
  ```

- [ ] **6. Add GitHub repository secrets**
  In the repo's Settings → Secrets and variables → Actions, add all secrets referenced in the workflow above.

- [ ] **7. Commit**
  ```bash
  git add docker/ .dockerignore .github/ next.config.ts
  git commit -m "feat: multi-stage Dockerfile, docker-compose, GitHub Actions CI with Playwright"
  ```

- [ ] **8. Push and verify CI passes**
  ```bash
  git push origin main
  ```
  Open the Actions tab → watch the `CI` workflow → all steps should pass green.

---

- [ ] **Phase 13 complete** ✓