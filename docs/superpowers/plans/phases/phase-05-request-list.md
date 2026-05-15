# Phase 5: Request List Page (Static)

> **Status:** - [x] Complete

**Goal:** Build the full tenant-scoped request list page matching the Figma — hero banner, "New Request" trigger card, status tab filters, card grid, empty state, and skeleton loader. No real-time yet (Pusher comes in Phase 9). No form yet (Phase 6).

**Prerequisite:** Phase 4 complete. Seed data exists in the DB.

---

## Figma reference

- **Hero banner**: dark rounded card, "Get expert help, instantly" heading, category tags grid on the right
- **Create Request section**: "New Request" card with document icon and `+` button (opens Sheet in Phase 6)
- **All Requests section**: status tab bar (All, Submitted, In Progress, Reviewing, Completed) + search input + filter button
- **Request cards**: date, submitter avatar, title, category breadcrumb, description excerpt, status badge(s) at bottom
- **Empty state**: document icon, "No requests found!", sub-text

---

## Files Created / Modified

| Action | Path |
|---|---|
| Create | `src/components/requests/status-badge.tsx` |
| Create | `src/components/requests/request-card.tsx` |
| Create | `src/components/requests/empty-state.tsx` |
| Create | `src/components/requests/request-grid.tsx` |
| Modify | `src/app/(app)/requests/page.tsx` |

---

## Steps

- [x] **1. Write `src/components/requests/status-badge.tsx`**
  ```tsx
  import { cn } from "@/lib/utils";
  import type { RequestStatus } from "@prisma/client";

  const styles: Record<RequestStatus, string> = {
    PENDING:     "bg-zinc-100 text-zinc-700 border-zinc-200",
    IN_PROGRESS: "bg-blue-50 text-blue-700 border-blue-200",
    BLOCKED:     "bg-rose-50 text-rose-700 border-rose-200",
    DONE:        "bg-emerald-50 text-emerald-700 border-emerald-200",
    CANCELLED:   "bg-zinc-100 text-zinc-500 border-zinc-200",
  };

  const labels: Record<RequestStatus, string> = {
    PENDING:     "New",
    IN_PROGRESS: "In Progress",
    BLOCKED:     "Blocked",
    DONE:        "Completed",
    CANCELLED:   "Cancelled",
  };

  export function StatusBadge({ status }: { status: RequestStatus }) {
    return (
      <span
        className={cn(
          "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
          styles[status],
        )}
      >
        {labels[status]}
      </span>
    );
  }
  ```

- [x] **2. Write `src/components/requests/request-card.tsx`**
  ```tsx
  import { formatDistanceToNow } from "date-fns";
  import { StatusBadge } from "./status-badge";
  import type { RequestStatus, RequestCategory } from "@prisma/client";

  const CATEGORY_LABELS: Record<RequestCategory, string> = {
    BUG:      "Bug Report",
    FEATURE:  "Feature Request",
    QUESTION: "Question",
    OTHER:    "Other",
  };

  type Props = {
    id: string;
    title: string;
    category: RequestCategory;
    description: string;
    status: RequestStatus;
    createdAt: string; // ISO string
    linearIdentifier: string | null;
  };

  export function RequestCard({
    id,
    title,
    category,
    description,
    status,
    createdAt,
    linearIdentifier,
  }: Props) {
    const date = new Date(createdAt);

    return (
      <article
        className="bg-card border border-border rounded-lg p-4 flex flex-col gap-3
                   hover:shadow-sm transition-shadow cursor-pointer"
        data-request-id={id}
      >
        {/* Top row: date + avatar placeholder */}
        <div className="flex items-center justify-between">
          <time className="text-xs text-muted-foreground">
            {date.toLocaleDateString("en-GB", {
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </time>
          <div className="w-7 h-7 rounded-full bg-muted flex items-center justify-center text-xs font-medium text-muted-foreground">
            ?
          </div>
        </div>

        {/* Title */}
        <h3 className="font-semibold text-sm leading-snug line-clamp-2">
          {title}
          {linearIdentifier && (
            <span className="ml-2 text-xs font-normal text-muted-foreground">
              {linearIdentifier}
            </span>
          )}
        </h3>

        {/* Category breadcrumb */}
        <p className="text-xs text-muted-foreground">
          {CATEGORY_LABELS[category]}
        </p>

        {/* Description excerpt */}
        <p className="text-xs text-muted-foreground line-clamp-2 flex-1">
          {description}
        </p>

        {/* Footer: status badge + relative time */}
        <div className="flex items-center justify-between pt-1 border-t border-border">
          <StatusBadge status={status} />
          <span className="text-xs text-muted-foreground">
            {formatDistanceToNow(date, { addSuffix: true })}
          </span>
        </div>
      </article>
    );
  }
  ```

  Install `date-fns`:
  ```bash
  pnpm add date-fns
  ```

- [x] **3. Write `src/components/requests/empty-state.tsx`**
  ```tsx
  import { FileText } from "lucide-react";

  export function RequestsEmpty() {
    return (
      <div className="flex flex-col items-center justify-center py-20 px-6 text-center">
        <div className="rounded-full bg-muted p-3 mb-4">
          <FileText className="h-6 w-6 text-muted-foreground" />
        </div>
        <p className="font-medium text-sm mb-1">No requests found!</p>
        <p className="text-xs text-muted-foreground">
          You can create a new request here.
        </p>
      </div>
    );
  }
  ```

- [x] **4. Write `src/components/requests/request-grid.tsx`**

  This is a **client component** so it can hold filter tab state. It receives the full list from the server and filters client-side (acceptable for ≤50 rows).
  ```tsx
  "use client";

  import { useState } from "react";
  import { RequestCard } from "./request-card";
  import { RequestsEmpty } from "./empty-state";
  import type { RequestStatus, RequestCategory } from "@prisma/client";

  type RequestRow = {
    id: string;
    title: string;
    category: RequestCategory;
    description: string;
    status: RequestStatus;
    createdAt: string;
    linearIdentifier: string | null;
  };

  type Tab = "ALL" | RequestStatus;

  const TABS: { value: Tab; label: string }[] = [
    { value: "ALL",        label: "All" },
    { value: "PENDING",    label: "Submitted" },
    { value: "IN_PROGRESS",label: "In Progress" },
    { value: "BLOCKED",    label: "Reviewing" },
    { value: "DONE",       label: "Completed" },
  ];

  export function RequestGrid({ requests }: { requests: RequestRow[] }) {
    const [activeTab, setActiveTab] = useState<Tab>("ALL");
    const [search, setSearch] = useState("");

    const filtered = requests.filter((r) => {
      const matchesTab = activeTab === "ALL" || r.status === activeTab;
      const matchesSearch =
        !search ||
        r.title.toLowerCase().includes(search.toLowerCase()) ||
        r.description.toLowerCase().includes(search.toLowerCase());
      return matchesTab && matchesSearch;
    });

    return (
      <div>
        {/* Tab bar + search */}
        <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
          <div className="flex items-center gap-1 bg-muted/50 rounded-lg p-1">
            {TABS.map(({ value, label }) => {
              const count =
                value === "ALL"
                  ? requests.length
                  : requests.filter((r) => r.status === value).length;
              return (
                <button
                  key={value}
                  onClick={() => setActiveTab(value)}
                  className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                    activeTab === value
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {label}
                  {count > 0 && (
                    <span className="ml-1.5 text-xs opacity-60">{count}</span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="relative">
            <input
              type="search"
              placeholder="Search…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 w-52 rounded-lg border border-input bg-background px-3 py-1
                         text-sm placeholder:text-muted-foreground
                         focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>

        {/* Card grid */}
        {filtered.length === 0 ? (
          <RequestsEmpty />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.map((r) => (
              <RequestCard key={r.id} {...r} />
            ))}
          </div>
        )}
      </div>
    );
  }
  ```

- [x] **5. Write the hero banner component** (inline in the page for simplicity)

  Create `src/components/requests/hero-banner.tsx`:
  ```tsx
  const CATEGORY_CHIPS = [
    "Google Ads", "Hubspot", "Facebook Ads", "Sales", "Product",
    "Finance", "Legal", "Design", "Talent", "Engineering",
    "Webflow", "Fulfillment", "Management", "Operations",
  ];

  export function HeroBanner() {
    return (
      <div
        className="rounded-xl p-8 flex flex-col md:flex-row items-start justify-between gap-6 mb-8"
        style={{ backgroundColor: "var(--nav-background)" }}
      >
        <div className="max-w-md">
          <h1 className="text-2xl font-bold text-white mb-2">
            Get expert help, instantly
          </h1>
          <p className="text-sm text-white/60">
            Rapidly pinpoint bottlenecks, schedule a targeted advisory session
            with our subject matter experts, and drive decisive improvements
            in your business performance.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 max-w-xs">
          {CATEGORY_CHIPS.map((chip) => (
            <span
              key={chip}
              className="text-xs px-2.5 py-1 rounded-full border border-white/20
                         text-white/70 bg-white/5"
            >
              {chip}
            </span>
          ))}
        </div>
      </div>
    );
  }
  ```

- [x] **6. Replace `src/app/(app)/requests/page.tsx`** with the real implementation
  ```tsx
  import { requireOrg } from "@/lib/auth";
  import { tenantRequests } from "@/lib/tenant";
  import { HeroBanner } from "@/components/requests/hero-banner";
  import { RequestGrid } from "@/components/requests/request-grid";
  import { FileText, Plus } from "lucide-react";

  export default async function RequestsPage() {
    const { orgId } = await requireOrg();
    const requests = await tenantRequests(orgId).list();

    const serialized = requests.map((r) => ({
      id: r.id,
      title: r.title,
      category: r.category,
      description: r.description,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      linearIdentifier: r.linearIdentifier,
    }));

    return (
      <div className="px-6 py-8 max-w-7xl mx-auto">
        <HeroBanner />

        {/* Create Request section */}
        <section className="mb-8">
          <h2 className="text-base font-semibold mb-3">Create Request</h2>
          <div className="inline-flex flex-col items-center gap-1 p-3 border border-border
                          rounded-lg bg-card hover:bg-muted/50 transition-colors cursor-pointer w-28">
            <div className="w-8 h-8 rounded bg-muted flex items-center justify-center relative">
              <FileText className="w-4 h-4 text-muted-foreground" />
              <Plus className="w-3 h-3 absolute -top-1 -right-1 text-foreground" />
            </div>
            <span className="text-xs font-medium">New Request</span>
          </div>
        </section>

        {/* All Requests section */}
        <section>
          <h2 className="text-base font-semibold mb-4">All Requests</h2>
          <RequestGrid requests={serialized} />
        </section>
      </div>
    );
  }
  ```

- [x] **7. Verify the page renders with seed data**
  ```bash
  pnpm dev
  ```
  Sign in as `member@acme.test` (Acme org active). `/requests` should show 2 Acme requests in cards. Sign out, sign in as `admin@acme.test` with Globex org active — should show 1 Globex request. The filter tabs should work client-side.

- [x] **8. Verify empty state**
  Switch to a fresh org with no requests — empty state illustration should appear.

- [x] **9. Commit**
  ```bash
  git add src/components/requests/ src/app/\(app\)/requests/page.tsx
  git commit -m "feat: request list page — hero, card grid, tab filters, empty state"
  ```

---

## Playwright note
No automated E2E tests yet. Tenant isolation will be tested in Phase 12 once the full submission flow exists.

---

- [x] **Phase 5 complete** ✓