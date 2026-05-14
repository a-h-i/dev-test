# Phase 11: UI Polish & Figma Match

> **Status:** - [ ] Complete

**Goal:** Verify the app matches the Figma designs pixel-accurately, complete the mobile responsive pass, add all missing loading/error states, and wire toast notifications for every user-initiated action.

**Prerequisite:** Phase 10 complete. All core features working.

---

## Figma cross-check checklist

Open the exported Figma images in `Dev Test - Design/` and the running app side by side at the same viewport width.

### Navigation bar
- [ ] Background is `var(--nav-background)` (≈ `oklch(0.08 0 0)`, near-black). No light/grey background.
- [ ] Nav links (`Home`, `Community`, `Company`, `Resources`, `Requests`) are visible and correctly spaced.
- [ ] `Requests` link has a white underline decoration when `/requests` is the active route. Add `usePathname()` logic in `app-shell.tsx` to apply `data-[active=true]` attribute.
- [ ] Right side: chat icon, bell icon, org switcher, user avatar — all in a row with correct gap.
- [ ] The nav does not wrap on 375px (mobile). If it does, collapse links to a hamburger menu or hide all non-essential links below `md`.

### Hero banner
- [ ] Rounded corners (≥ `rounded-xl`). Background near-black, matching nav.
- [ ] Heading: "Get expert help, instantly" — bold, white, ~24px.
- [ ] Subtitle: white, 60% opacity, ~14px.
- [ ] Category chips on the right: small rounded-full pills with white/20 border. Wrap correctly at small widths.
- [ ] The banner shrinks gracefully on mobile — heading + chips stack vertically.

### New Request trigger card
- [ ] Square-ish card with border, document icon, `+` badge, "New Request" label.
- [ ] Hover: subtle background change.
- [ ] Clicking opens the Sheet immediately (no navigation).

### Request cards
- [ ] Date in top-left (locale-formatted, e.g. "19 April 2025").
- [ ] Avatar circle top-right (placeholder initials or grey circle until Clerk user data is fetched).
- [ ] Title: semibold, 14px, 2-line clamp.
- [ ] Category breadcrumb: muted, 12px.
- [ ] Description: muted, 12px, 2-line clamp.
- [ ] Status badge matches the colour table in `status-badge.tsx`.
- [ ] Relative time bottom-right ("2 hours ago").
- [ ] Thin divider between badge and time.
- [ ] Card hover lifts with `hover:shadow-sm`.

### New Request sheet
- [ ] Sheet slides in from the right.
- [ ] Step indicator shows "Business Area ›  Details".
- [ ] Category list: icon + title + subtitle + chevron, full-width rows with hover highlight.
- [ ] Step 2: title + description inputs, field-level error messages, Submit + Back buttons.
- [ ] Closing the sheet resets back to Step 1.

### Filter tabs
- [ ] Active tab has white background + shadow. Inactive tabs are muted text.
- [ ] Count badge on each tab (e.g., "All 3").
- [ ] Search input right-aligned, rounded, placeholder "Search…".

### Empty state
- [ ] Centred document icon in a muted circle.
- [ ] "No requests found!" — medium weight.
- [ ] "You can create a new request here." — muted, smaller.

### Connection pill
- [ ] "Live" pill: green dot, emerald text/background.
- [ ] "Reconnecting…" pill: amber.
- [ ] "Disconnected" pill: rose.
- [ ] Pill sits in the right-hand side of the "All Requests" header row.

### Admin table
- [ ] Table has rounded border, row hover, correct column widths.
- [ ] Org name in its own column with `data-testid="row-org"`.
- [ ] Status column uses `StatusBadge`.
- [ ] "Update" button → opens `StatusUpdateDialog`.
- [ ] Mobile: collapses to stacked cards (hidden `md:block` / visible `md:hidden` pattern).

### Impersonation banner
- [ ] Amber strip below the nav. Text: "Viewing as org: `<orgId>`".
- [ ] "Stop viewing" link right-aligned, underlined.
- [ ] Never obscures page content.

---

## Responsive mobile pass (375px viewport in Chrome DevTools)

- [ ] Nav: no overflow. If links overflow, add `overflow-hidden` and show only the "Requests" link + icons on mobile.
- [ ] Hero: heading + chips stack vertically. Chips wrap to 2–3 per row.
- [ ] Create Request section: the "New Request" card stays visible.
- [ ] Request cards: single column (`grid-cols-1`).
- [ ] Sheet: `w-full` on mobile (already set in the Sheet component).
- [ ] Admin table: stacked cards visible, table hidden on mobile.
- [ ] Toast notifications: appear at top-right without overlapping the nav.
- [ ] No horizontal scroll on any page.

---

## Toast notifications audit

Confirm `toast.success` / `toast.error` is called for:
- [ ] New request submitted — `"Request submitted successfully"`
- [ ] Manual status update — `"Status updated"` (in admin dialog)
- [ ] Status auto-updated via Pusher `request:status` event — `"Status updated: In Progress"` (add this in `request-list-realtime.tsx`'s `onStatus` handler)
- [ ] Pusher connection lost → `toast.error("Realtime connection lost")` (add in `use-org-channel.ts` when status transitions to `"failed"`)
- [ ] Impersonation started — `"Viewing as Acme Inc."` (add in `startImpersonationAction`)

---

## Missing loading / error states

- [ ] `src/app/(app)/requests/loading.tsx` — renders 5× `Skeleton` rows (Phase 4, done).
- [ ] `src/app/(app)/requests/error.tsx` — renders with `reset` button (Phase 4, done).
- [ ] `src/app/(admin)/admin/loading.tsx` — renders 8× `Skeleton` rows (Phase 4, done).
- [ ] `src/app/(admin)/admin/error.tsx` — create if missing:
  ```tsx
  "use client";
  import { Button } from "@/components/ui/button";
  export default function Error({ error, reset }: { error: Error; reset: () => void }) {
    return (
      <div className="p-6 space-y-4">
        <h2 className="font-semibold">Something went wrong</h2>
        <p className="text-sm text-muted-foreground">{error.message}</p>
        <Button onClick={reset} variant="outline" size="sm">Retry</Button>
      </div>
    );
  }
  ```

---

## Nav active-state highlight

Update `src/components/layout/app-shell.tsx` to use `usePathname()`:
```tsx
"use client";  // add this directive if not already present
import { usePathname } from "next/navigation";

// In the link:
const pathname = usePathname();
// ...
<Link
  key={href}
  href={href}
  data-active={pathname.startsWith(href) && href !== "/"}
  className="..."
>
  {label}
</Link>
```
Since `AppShell` will now be a client component, the `layout.tsx` can remain a server component by importing `AppShell` as a child.

---

## Final visual pass

- [ ] Run `pnpm dev`, navigate all routes.
- [ ] Check on three viewports: 375px, 768px, 1280px.
- [ ] Screenshot `/requests` with requests visible and compare to `Dev Test - Design/Request Hub - Few Requests.png`.
- [ ] Screenshot `/admin` and compare to the admin table layout.

---

## Commit

- [ ] **Commit**
  ```bash
  git add src/
  git commit -m "polish: Figma pixel-match, mobile responsive, toast coverage, loading/error states"
  ```

---

- [ ] **Phase 11 complete** ✓