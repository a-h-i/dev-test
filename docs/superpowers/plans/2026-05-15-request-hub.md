# Request Hub — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a production-ready multi-tenant Request Hub for the Ladd & Co. technical task — form submission → Linear issue → real-time status updates via Pusher → admin dashboard with impersonation.

**Architecture:** Multi-tenant via Clerk organisations; every DB read/write scoped by `orgId` from the session (never from form data). New request form is a multi-step Sheet component (Figma-matched); realtime is Pusher private channels per org; admin has a cross-tenant view protected by `super_admin` metadata flag.

**Tech Stack:** Next.js 16 (App Router, Turbopack, `proxy.ts`), TypeScript strict, PostgreSQL + Prisma, Clerk orgs, Linear SDK + webhooks, Pusher Channels, Tailwind v4 + shadcn/ui (new-york), pnpm, Playwright, Docker, Vercel.

---

## Phase Index

| # | Phase | Status |
|---|---|--------|
| 1 | [Bootstrap & Foundation](phases/phase-01-bootstrap.md) | - [x]  |
| 2 | [Database Schema & Prisma](phases/phase-02-database.md) | - [x]  |
| 3 | [Clerk Auth & Proxy](phases/phase-03-clerk-auth.md) | - [x]  |
| 4 | [App Shell & Layouts](phases/phase-04-app-shell.md) | - [x]  |
| 5 | [Request List Page (Static)](phases/phase-05-request-list.md) | - [x]  |
| 6 | [Request Submission](phases/phase-06-request-submission.md) | - [x]  |
| 7 | [Linear Integration](phases/phase-07-linear.md) | - [x]  |
| 7a | [Linear Settings Page](phases/phase-07a-linear-settings.md) | - [x]  |
| 8 | [Linear Webhook Handler](phases/phase-08-linear-webhook.md) | - [x]  |
| 9 | [Pusher Real-time](phases/phase-09-pusher-realtime.md) | - [x]  |
| 10 | [Admin Dashboard](phases/phase-10-admin-dashboard.md) | - [x]  |
| 11 | [UI Polish & Figma Match](phases/phase-11-ui-polish.md) | - [x]  |
| 12 | [Playwright E2E Tests](phases/phase-12-playwright-e2e.md) | - [ ]  |
| 13 | [Docker & GitHub Actions CI](phases/phase-13-docker-and-ci.md) | - [ ]  |
| 14 | [Vercel Deploy](phases/phase-14-deploy.md) | - [ ]  |

---

## Critical invariants (never break these)

1. **Tenant isolation** — every `prisma.request.*` call that isn't in `admin.ts` must go through `tenantRequests(orgId)`. `orgId` always comes from `auth()`, never from form data or URL params.
2. **Webhook raw body** — `src/app/api/webhooks/linear/route.ts` must call `req.text()` before any JSON parsing. Re-stringifying breaks the HMAC signature.
3. **Private Pusher channels** — channel name must start `private-org-`. The auth endpoint checks that the requesting user's session `orgId` matches the requested channel.
4. **Async params** — Next.js 16 makes `params` and `searchParams` async. Always `await props.params`.
5. **proxy.ts not middleware.ts** — Next.js 16 renames the middleware file. If you see `middleware.ts`, it won't run.

---

## Build order rationale

Phases 1–4 are infrastructure with no user-visible output. Phases 5–6 give you a testable request list + form. Phases 7–9 are the integration risk (Linear + webhook + Pusher) — build and manually test each before moving to the next. Phase 10 (admin) builds on Phase 9's Pusher infrastructure. Phases 11–14 are quality and delivery.

**Estimated pace:** Phases 1–4 in a few hours. Phases 5–9 are the bulk of the work (1–1.5 days). Phases 10–14 are the final push (half day).

---

## E2E test summary

| Test file | What it proves |
|---|---|
| `tenant-isolation.spec.ts` | Acme cannot see Globex's requests in list or by direct URL |
| `submit-request.spec.ts` | Form validates, submits, card appears with PENDING badge |
| `admin-cross-tenant.spec.ts` | Super-admin sees both orgs; org filter narrows correctly |
| `realtime-status.spec.ts` | Admin status update propagates to member tab via Pusher |

The tenant isolation test is the single most important E2E test — it directly exercises the property the grader will check by switching between two orgs.