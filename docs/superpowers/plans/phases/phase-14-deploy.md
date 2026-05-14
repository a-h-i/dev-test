# Phase 14: Vercel Deploy

> **Status:** - [ ] Complete

**Goal:** Deploy the app to Vercel, configure all environment variables, run migrations against the production database, verify every deliverable from the brief works on the live URL, and prepare the PR + Loom notes.

**Prerequisite:** Phase 13 complete. All tests passing locally.

---

## Steps

- [ ] **1. Create the production Postgres database**

  Use Vercel Postgres (easiest integration) or Neon / Supabase:
  - Vercel Dashboard → Storage → Create Database → Postgres.
  - Copy the `DATABASE_URL` (pooled connection string) into Vercel env vars.
  - Alternatively, use Neon: create a project, copy the connection string.

- [ ] **2. Push the repo to GitHub** (if not already done)
  ```bash
  git remote add origin https://github.com/<your-username>/request-hub.git
  git push -u origin main
  ```

- [ ] **3. Import the project into Vercel**
  - vercel.com → Add New Project → Import from GitHub.
  - Framework: **Next.js** (auto-detected).
  - Root directory: `.` (repo root).
  - Build command: leave as default (`pnpm build` which runs `prisma generate && prisma migrate deploy && next build`).

- [ ] **4. Set all environment variables in Vercel**

  Under Project → Settings → Environment Variables, add every key from `.env.example`:

  | Key | Value source |
  |---|---|
  | `DATABASE_URL` | Vercel Postgres / Neon connection string |
  | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk dashboard |
  | `CLERK_SECRET_KEY` | Clerk dashboard |
  | `LINEAR_API_KEY` | Linear settings |
  | `LINEAR_TEAM_ID` | `pnpm tsx scripts/list-linear-teams.ts` |
  | `LINEAR_WEBHOOK_SECRET` | Linear webhook settings |
  | `PUSHER_APP_ID` | Pusher dashboard |
  | `PUSHER_KEY` | Pusher dashboard |
  | `PUSHER_SECRET` | Pusher dashboard |
  | `PUSHER_CLUSTER` | Pusher dashboard |
  | `NEXT_PUBLIC_PUSHER_KEY` | Same value as `PUSHER_KEY` |
  | `NEXT_PUBLIC_PUSHER_CLUSTER` | Same value as `PUSHER_CLUSTER` |
  | `NEXT_PUBLIC_APP_URL` | Your Vercel URL, e.g. `https://request-hub.vercel.app` |
  | `SEED_ACME_ORG_ID` | Clerk org ID for Acme |
  | `SEED_GLOBEX_ORG_ID` | Clerk org ID for Globex |

- [ ] **5. Update the Linear webhook URL**
  - Linear → Settings → API → Webhooks → edit the existing webhook.
  - Change the URL to `https://<your-vercel-domain>/api/webhooks/linear`.

- [ ] **6. Trigger the first deploy**
  Push a commit or click "Redeploy" in Vercel. Watch the build log:
  - `prisma generate` — should succeed.
  - `prisma migrate deploy` — should apply the `init` migration against the prod DB.
  - `next build` — should succeed.

- [ ] **7. Run the production seed** (one-time, to populate test data)
  ```bash
  DATABASE_URL="<prod-connection-string>" pnpm prisma db seed
  ```

- [ ] **8. Smoke test the live URL — deliverables checklist**

  Work through the brief's deliverables one by one:

  - [ ] **Auth across two companies**: Sign in as `member@acme.test` → `/requests` shows Acme requests. Switch org → Globex requests appear. No cross-contamination.
  - [ ] **Form creating Linear tasks**: Submit a new request → Linear board shows the new issue with correct title and org metadata in the description.
  - [ ] **Real-time updates**: Open two browser windows. Submit from one → other updates without reload. Connection pill shows "Live".
  - [ ] **Admin dashboard**: Sign in as `super@laddco.test` → `/admin` shows all requests from both orgs. Filter by org works. Manual status update dialog works.
  - [ ] **Linear → browser status flow**: Change an issue's state in Linear → within 60 seconds, the browser card updates without a reload.
  - [ ] **Mobile**: Open the live URL on a real phone or in Chrome DevTools 375px mode. All pages render correctly. Form submittable.

- [ ] **9. Update `NEXT_PUBLIC_APP_URL` in Vercel** to the final Vercel domain if it was left as `localhost`.

- [ ] **10. Prepare the PR description**

  The brief asks for a PR containing:
  - Live URL: `https://<your-vercel-domain>`
  - Loom link (recorded separately)
  - Bonus checklist:
    - [x] Playwright E2E tests (+3)
    - [x] GitHub Actions (+2)
    - [x] Docker multi-stage Dockerfile (+1)
    - [ ] WebSocket-based updates beyond webhooks (+4) — not implemented
    - [ ] Optimistic updates, caching (+2) — not implemented
    - [ ] Sentry (+0.5) — not implemented

- [ ] **11. Loom walkthrough topics** (3–5 minutes)

  Cover these points in the recording:
  1. **Project structure** — show the route groups `(app)` and `(admin)`, the `lib/` layer, `server/actions/`.
  2. **Multi-tenancy** — `proxy.ts` protects routes; `requireOrg()` extracts `orgId` from session; every query passes `{ orgId }` via `tenantRequests(orgId)`.
  3. **Real-time wiring** — submit action triggers `pusherServer.trigger(private-org-{orgId})` → browser hook receives `request:created` → state update → re-render. No reload.
  4. **Scaling decisions**:
     - Pusher vs self-hosted WebSocket: Pusher is faster to ship with built-in auth, reconnection, and presence. At scale: Ably for better fan-out, or a sticky-session ws server.
     - Webhook idempotency: current implementation is last-write-wins. Production would need per-event timestamps to handle out-of-order delivery.
  5. **Shortcuts taken**:
     - `super_admin` in Clerk user metadata rather than a real RBAC table with audit log.
     - Org name resolution via env vars rather than a DB-synced org table.
     - No retry queue for failed Linear calls.

- [ ] **12. Final commit + tag**
  ```bash
  git add .
  git commit -m "chore: production deploy configuration"
  git tag v1.0.0
  git push origin main --tags
  ```

- [ ] **13. Open the PR on GitHub**
  ```bash
  gh pr create \
    --title "Request Hub — Ladd & Co. technical task" \
    --body "$(cat <<'EOF'
  ## Live URL
  https://<your-vercel-domain>

  ## Loom walkthrough
  https://loom.com/...

  ## What's built
  - Multi-tenant auth (Clerk orgs) with strict `orgId` scoping on every DB query
  - Request submission form (multi-step Sheet) → auto-creates Linear issue
  - Real-time status updates via Pusher private channels (no page reload)
  - Admin dashboard with cross-tenant table, org filter, manual status updates, impersonation
  - Figma-matched UI (dark nav, card grid, status badges, empty/loading/error states)

  ## Bonus checklist
  - [x] Playwright E2E tests (+3) — `tests/e2e/`
  - [x] GitHub Actions CI (+2) — `.github/workflows/ci.yml`
  - [x] Docker multi-stage Dockerfile (+1) — `docker/`

  ## Known shortcuts (mentioned in Loom)
  - Pusher over WebSockets — faster to ship, handles reconnect/auth; Ably or self-hosted ws at scale
  - Webhook last-write-wins — acceptable for this brief; production needs event timestamps for ordering
  - `super_admin` in Clerk metadata — works here; production would use an RBAC table + audit log

  🤖 Generated with [Claude Code](https://claude.com/claude-code)
  EOF
  )"
  ```

---

- [ ] **Phase 14 complete** ✓

---

## Post-submission checklist

- [ ] PR URL shared with Fletcher Ladd.
- [ ] Loom link shared.
- [ ] Live URL verified working on mobile.
- [ ] All must-have features confirmed on live URL.