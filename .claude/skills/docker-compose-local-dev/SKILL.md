---
name: docker-compose-local-dev
description: Use this skill when setting up the Docker bonus deliverable — a multi-stage Dockerfile for the Next.js 16 app and a docker-compose.yml that brings up the app + Postgres locally with one command (`docker compose up`). The brief allocates +1 point for "Docker (multi-stage Dockerfile + compose)". Covers the Dockerfile stages, the Next.js standalone output mode, the compose file with Postgres + healthcheck, env wiring, and the migration-on-startup pattern.
---

# Docker + docker-compose for Local Dev

The bonus item: a working `docker compose up` that spins up Postgres and the app together. The two pieces are a multi-stage Dockerfile (small final image, fast rebuilds) and a compose file (services, networking, env).

## Enable Next.js standalone output

The Dockerfile is much simpler if Next.js emits a self-contained build. In `next.config.ts`:

```ts
// next.config.ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
};

export default nextConfig;
```

This makes `next build` produce `.next/standalone/` (a minimal app with only the dependencies it actually uses) and `.next/static/` (assets). The Dockerfile copies these and runs `node server.js`. Total final-image size is roughly 200–300 MB instead of 1+ GB.

## The Dockerfile

```dockerfile
# docker/Dockerfile

# ------------ Stage 1: deps ------------
# Install dependencies based on lockfile only. Cached unless lockfile changes.
FROM node:22-alpine AS deps
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app

# Enable corepack so pnpm matches the project's pnpm-lock.yaml
RUN corepack enable

COPY package.json pnpm-lock.yaml ./
COPY prisma ./prisma
RUN pnpm install --frozen-lockfile

# ------------ Stage 2: builder ------------
FROM node:22-alpine AS builder
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app
RUN corepack enable

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Generate Prisma client
RUN pnpm prisma generate

# Build Next.js. Standalone output ends up in .next/standalone
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

# ------------ Stage 3: runner ------------
FROM node:22-alpine AS runner
RUN apk add --no-cache openssl
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# Run as non-root
RUN addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 nextjs

# Copy the standalone build, the public folder, and the static assets.
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public

# Prisma migrate deploy needs the schema and migrations
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/@prisma ./node_modules/@prisma

USER nextjs
EXPOSE 3000

# Run migrations then start the server.
CMD ["sh", "-c", "node node_modules/prisma/build/index.js migrate deploy && node server.js"]
```

Three things worth flagging:

1. **`libc6-compat` and `openssl`** — Prisma's binary engines need them on Alpine. Without these you'll see "PrismaClientInitializationError: Unable to load Prisma engine."
2. **Standalone copy includes `node_modules/.prisma` and `node_modules/@prisma`** — the standalone tracer doesn't always pick these up correctly because Prisma resolves engines at runtime via filesystem paths.
3. **`migrate deploy` on startup** — applies pending migrations idempotently. If none pending, no-op. Safe to run on every container start.

## .dockerignore

Without this, the build context is huge (includes `node_modules` from your host, `.next`, etc.) and the build is slow.

```gitignore
# .dockerignore
node_modules
.next
.git
.env
.env*.local
.vscode
.vercel
README.md
Dockerfile
docker-compose*.yml
playwright-report
test-results
coverage
*.log
```

## docker-compose.yml

```yaml
# docker/docker-compose.yml
services:
  postgres:
    image: postgres:16-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: requesthub
    ports:
      - "5432:5432"
    volumes:
      - postgres-data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s
      timeout: 5s
      retries: 10

  app:
    build:
      context: ..
      dockerfile: docker/Dockerfile
    restart: unless-stopped
    depends_on:
      postgres:
        condition: service_healthy
    environment:
      DATABASE_URL: postgresql://postgres:postgres@postgres:5432/requesthub
      # The rest come from docker/.env (see below)
    env_file:
      - .env
    ports:
      - "3000:3000"

volumes:
  postgres-data:
```

`depends_on` with `condition: service_healthy` ensures the app waits for Postgres to actually accept connections — not just for the container to be running. Without this, `prisma migrate deploy` on app startup races Postgres and fails with a connection refused.

## Env handling

Don't bake secrets into the image. Two layers:

1. **`docker/.env`** — local secrets for compose. Git-ignored. Compose reads it via `env_file: - .env`.
2. **`.env.example`** at the repo root — the template. Committed.

Sample `docker/.env` (operator copies and fills in):

```bash
# Clerk (use test instance keys)
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up

# Linear
LINEAR_API_KEY=lin_api_...
LINEAR_TEAM_ID=...
LINEAR_WEBHOOK_SECRET=...

# Pusher
PUSHER_APP_ID=...
PUSHER_KEY=...
PUSHER_SECRET=...
PUSHER_CLUSTER=eu
NEXT_PUBLIC_PUSHER_KEY=...
NEXT_PUBLIC_PUSHER_CLUSTER=eu

# App
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

`DATABASE_URL` is set by compose's `environment:` block, not the env file, because it points to the in-network Postgres hostname `postgres` (compose's service name). Don't override it in the .env file.

## One-command bring-up

```bash
# from repo root
cp docker/.env.example docker/.env
# fill in real secrets in docker/.env

docker compose -f docker/docker-compose.yml up --build
```

After ~2 minutes (first build), the app is at `http://localhost:3000` and Postgres at `localhost:5432`. Migrations have run.

For a faster reboot after first build:

```bash
docker compose -f docker/docker-compose.yml up
```

To reset state:

```bash
docker compose -f docker/docker-compose.yml down --volumes
```

## Public webhooks during local Docker dev

If you want Linear webhooks to actually fire while everything runs in Docker, use ngrok pointed at `localhost:3000`:

```bash
ngrok http 3000
# Update the Linear webhook URL to https://<random>.ngrok-free.app/api/webhooks/linear
```

ngrok runs on the host, not in the compose network. It tunnels into the host's port 3000, which compose has mapped to the app. Works without changes.

## Build performance: cache mounts

For local iteration speed, BuildKit's cache mounts shave ~30 seconds off rebuilds:

```dockerfile
# In the deps stage:
RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile
```

Requires Docker BuildKit (default on recent Docker Desktop). If your build environment doesn't support it, drop the `--mount` line.

## A `dev` compose variant (optional)

Sometimes useful: a compose file that runs the app via `pnpm dev` with hot reload, mounting the source. This is *not* the deliverable, but it's a nice ergonomics extra:

```yaml
# docker/docker-compose.dev.yml
services:
  postgres:
    extends:
      file: docker-compose.yml
      service: postgres

  app:
    image: node:22-alpine
    working_dir: /app
    command: sh -c "corepack enable && pnpm install && pnpm prisma migrate deploy && pnpm dev"
    depends_on:
      postgres:
        condition: service_healthy
    environment:
      DATABASE_URL: postgresql://postgres:postgres@postgres:5432/requesthub
    env_file:
      - .env
    ports:
      - "3000:3000"
    volumes:
      - ../:/app
      - /app/node_modules   # don't shadow host's node_modules
      - /app/.next
```

`docker compose -f docker/docker-compose.dev.yml up`. Lets you edit code in your editor and see hot reload in the container.

## Vercel deploy still works

The Dockerfile and compose file are for local dev (the bonus). The Vercel deploy uses Vercel's own build process — it ignores `Dockerfile`. So having Docker config doesn't break the live deploy.

If asked in the Loom: "I added Docker for local reproducibility — Vercel's primary deploy doesn't touch it; it's there so a teammate can `docker compose up` and have a working stack without installing Node, Postgres, or pnpm locally."

## Common mistakes

- **No `output: "standalone"` in next.config.ts** — image bloats; the Dockerfile copies the wrong things; runtime errors about missing files. The standalone output is essentially required for a clean Docker build.
- **Missing `libc6-compat`/`openssl` on Alpine** — Prisma engine fails to load. Symptom: `Cannot find module '@prisma/client/runtime/library'` or "PrismaClientInitializationError" at first query.
- **Forgetting to copy Prisma engines into the runner stage** — Prisma client at runtime can't find its native binaries. Copy `.prisma/` and `@prisma/` from `node_modules`.
- **No `depends_on: condition: service_healthy`** — first compose up fails with "ECONNREFUSED postgres:5432" because the app started before Postgres was ready. Either healthcheck, or add a wait-for script.
- **Hardcoding `DATABASE_URL=...localhost:5432`** in the env file — `localhost` from inside the app container is the container itself, not Postgres. Use the service name `postgres`.
- **`migrate dev` in the container CMD** — interactive command, fails in CI/Docker context. Always `migrate deploy`.
- **Including `.env` in the image** — never bake secrets. Pass at runtime via `env_file` or `environment`.
- **Running as root** — minor but real lint. The Dockerfile creates a `nextjs` user and switches to it.
- **Mounting the whole repo into the prod image** — defeats the multi-stage build. The dev compose variant mounts source for hot reload; the prod compose does not.
