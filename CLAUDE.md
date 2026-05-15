# Request Hub — Build Conventions

## Local Database

PostgreSQL is managed by Docker Compose. Before running any command that requires the database (migrations, seeds, `pnpm dev`), start the DB:

```bash
docker compose -f docker/docker-compose.yml up -d postgres
```

Wait for the health check to pass (`healthy` status) before running Prisma commands. To stop:

```bash
docker compose -f docker/docker-compose.yml down
```

Data persists in the `docker_postgres-data` Docker volume between restarts. To wipe and reset: `docker compose -f docker/docker-compose.yml down --volumes`.

Before any other work in this project, invoke the `request-hub-architecture` skill to load the project's architecture, lifecycle, role model, environment variables, and the index of the other skills available in this repo. This is required at the start of every session, even for what appear to be small tasks — most "small" tasks here touch tenant isolation or the request lifecycle.

After loading `request-hub-architecture`, consult its skill index to decide which other skills to load for the specific task at hand. Examples:

- Editing `prisma/schema.prisma` or any file under `src/lib/tenant.ts` → `prisma-tenant-scoped-schema`
- Editing `src/proxy.ts`, any `app/` route, or any server action → `nextjs16-app-conventions`
- Editing anything auth-related, `src/lib/auth.ts`, or layouts under `(app)`/`(admin)` → `clerk-multi-tenant-orgs`
- Editing `src/app/api/webhooks/linear/route.ts` → `linear-webhook-handler`
- Editing `src/lib/linear.ts` or the submit server action's Linear call → `linear-api-create-issue`
- Editing anything under `src/lib/pusher-*` or `src/components/realtime/` → `pusher-realtime-channels`
- Editing components under `src/components/ui/` or any visual file → `shadcn-ui-figma-match`
- Adding/editing tests under `tests/e2e/` → `playwright-e2e-tests`
- Editing `docker/Dockerfile` or `docker/docker-compose.yml` → `docker-compose-local-dev`

Tenant isolation is the single biggest failure mode for this project. Every database read or write that touches `Request` must be scoped by `orgId` from the session, never from form data or URL params. If unsure, re-read `prisma-tenant-scoped-schema`.