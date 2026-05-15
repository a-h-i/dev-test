# Phase 1: Bootstrap & Project Foundation

> **Status:** - [ ] Complete

**Goal:** Scaffold the Next.js 16 project, configure Tailwind v4 + shadcn/ui with Figma design tokens, install all dependencies, and establish the repo structure so every subsequent phase builds on a known-good base.

---

## Files Created / Modified

| Action | Path |
|---|---|
| Create | `package.json`, `next.config.ts`, `tsconfig.json` (via create-next-app) |
| Create | `components.json` (shadcn init) |
| Modify | `src/app/globals.css` — Figma design tokens |
| Create | `.env.example` |
| Create | `.gitignore` |

---

## Steps

- [x] **1. Scaffold the app**

  Run from the repo root (the directory already exists, use `.`):
  ```bash
  pnpm create next-app@latest . \
    --typescript \
    --app \
    --tailwind \
    --eslint \
    --src-dir \
    --import-alias "@/*" \
    --use-pnpm \
    --no-git
  ```
  When prompted for project name, accept the default (current directory).

- [x] **2. Verify dev server starts**
  ```bash
  pnpm dev
  ```
  Expected: compiles successfully, `http://localhost:3000` returns the Next.js default page.
  Stop the server (`Ctrl+C`).

- [x] **3. Install runtime dependencies**
  ```bash
  pnpm add \
    @clerk/nextjs \
    @prisma/client \
    @linear/sdk \
    pusher \
    pusher-js \
    zod \
    sonner
  ```

- [x] **4. Install dev dependencies**
  ```bash
  pnpm add -D prisma tsx
  ```

- [x] **5. Initialise shadcn/ui**
  ```bash
  pnpm dlx shadcn@latest init
  ```
  Answer the prompts:
  - Style: **new-york**
  - Base color: **neutral**
  - CSS variables: **Yes**
  - React Server Components: **Yes**

  This creates `components.json` and updates `src/app/globals.css`.

- [x] **6. Install all required shadcn components in one pass**
  ```bash
  pnpm dlx shadcn@latest add \
    button input textarea select label \
    form card badge \
    table \
    dialog sheet alert-dialog \
    dropdown-menu \
    sonner \
    skeleton \
    tabs \
    separator \
    avatar
  ```

- [x] **7. Update `globals.css` with Figma design tokens**

  Replace the generated `src/app/globals.css` entirely:
  ```css
  @import "tailwindcss";
  @import "tw-animate-css";

  @custom-variant dark (&:is(.dark *));

  :root {
    /* Figma: off-white page background */
    --background: oklch(0.98 0 0);
    --foreground: oklch(0.13 0 0);

    /* Cards */
    --card: oklch(1 0 0);
    --card-foreground: oklch(0.13 0 0);

    /* Popovers / dropdowns */
    --popover: oklch(1 0 0);
    --popover-foreground: oklch(0.13 0 0);

    /* Primary = near-black (matches Figma's dark buttons + nav) */
    --primary: oklch(0.13 0 0);
    --primary-foreground: oklch(0.98 0 0);

    /* Secondary = light grey */
    --secondary: oklch(0.96 0 0);
    --secondary-foreground: oklch(0.13 0 0);

    /* Muted */
    --muted: oklch(0.96 0 0);
    --muted-foreground: oklch(0.55 0 0);

    /* Accent */
    --accent: oklch(0.96 0 0);
    --accent-foreground: oklch(0.13 0 0);

    /* Destructive */
    --destructive: oklch(0.577 0.245 27.325);
    --destructive-foreground: oklch(0.98 0 0);

    /* Borders & inputs */
    --border: oklch(0.92 0 0);
    --input: oklch(0.92 0 0);
    --ring: oklch(0.13 0 0);

    /* Border radius — Figma cards use ~8px */
    --radius: 0.5rem;

    /* Sidebar (not used but shadcn requires) */
    --sidebar: oklch(0.98 0 0);
    --sidebar-foreground: oklch(0.13 0 0);
    --sidebar-primary: oklch(0.13 0 0);
    --sidebar-primary-foreground: oklch(0.98 0 0);
    --sidebar-accent: oklch(0.96 0 0);
    --sidebar-accent-foreground: oklch(0.13 0 0);
    --sidebar-border: oklch(0.92 0 0);
    --sidebar-ring: oklch(0.13 0 0);

    /* Nav — Figma: very dark top bar */
    --nav-background: oklch(0.08 0 0);
    --nav-foreground: oklch(0.95 0 0);
  }

  @theme inline {
    --color-background: var(--background);
    --color-foreground: var(--foreground);
    --color-card: var(--card);
    --color-card-foreground: var(--card-foreground);
    --color-popover: var(--popover);
    --color-popover-foreground: var(--popover-foreground);
    --color-primary: var(--primary);
    --color-primary-foreground: var(--primary-foreground);
    --color-secondary: var(--secondary);
    --color-secondary-foreground: var(--secondary-foreground);
    --color-muted: var(--muted);
    --color-muted-foreground: var(--muted-foreground);
    --color-accent: var(--accent);
    --color-accent-foreground: var(--accent-foreground);
    --color-destructive: var(--destructive);
    --color-destructive-foreground: var(--destructive-foreground);
    --color-border: var(--border);
    --color-input: var(--input);
    --color-ring: var(--ring);
    --color-nav-background: var(--nav-background);
    --color-nav-foreground: var(--nav-foreground);
    --radius-lg: var(--radius);
    --radius-md: calc(var(--radius) - 2px);
    --radius-sm: calc(var(--radius) - 4px);
  }

  * {
    border-color: var(--border);
  }

  body {
    background-color: var(--background);
    color: var(--foreground);
    font-family: ui-sans-serif, system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  ```

- [x] **8. Update `next.config.ts`**
  ```ts
  // next.config.ts
  import type { NextConfig } from "next";

  const nextConfig: NextConfig = {
    // Turbopack is the default in Next.js 16 — no flags needed.
  };

  export default nextConfig;
  ```

- [x] **9. Create `.env.example`**
  ```bash
  # Database
  DATABASE_URL="postgresql://postgres:postgres@localhost:5432/requesthub"

  # Clerk
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
  CLERK_SECRET_KEY=

  # Linear — configured per-org via /settings (stored in OrgLinearConfig DB table)
  # No global Linear env vars — each org sets their own API key, team, and webhook secret.

  # Pusher
  PUSHER_APP_ID=
  PUSHER_KEY=
  PUSHER_SECRET=
  PUSHER_CLUSTER=eu
  NEXT_PUBLIC_PUSHER_KEY=
  NEXT_PUBLIC_PUSHER_CLUSTER=eu

  # App
  NEXT_PUBLIC_APP_URL=http://localhost:3000

  # Seed (Clerk org/user IDs for local dev)
  SEED_ACME_ORG_ID=org_REPLACE_ACME
  SEED_GLOBEX_ORG_ID=org_REPLACE_GLOBEX
  SEED_ACME_USER_ID=user_REPLACE_ACME
  SEED_GLOBEX_USER_ID=user_REPLACE_GLOBEX
  ```

- [x] **10. Copy `.env.example` to `.env.local`** (fill in real values later per phase)
  ```bash
  cp .env.example .env.local
  ```

- [x] **11. Verify the project compiles clean**
  ```bash
  pnpm build
  ```
  Expected: exits 0 with no TypeScript errors.

- [x] **12. Commit**
  ```bash
  git add -A
  git commit -m "chore: bootstrap Next.js 16 + shadcn/ui + Tailwind v4 with Figma tokens"
  ```

---

## Playwright note
No E2E tests at this phase — there is no app logic yet to test.

---

- [ ] **Phase 1 complete** ✓