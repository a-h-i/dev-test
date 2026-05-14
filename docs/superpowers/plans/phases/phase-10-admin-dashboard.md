# Phase 10: Admin Dashboard

> **Status:** - [ ] Complete

**Goal:** Build the super-admin dashboard at `/admin` — cross-tenant request table, filter by org (Acme / Globex / All), manual status updates via a dialog, and basic impersonation (cookie-based "view as org" with a persistent amber banner).

**Prerequisite:** Phase 9 complete. `super@laddco.test` has `publicMetadata.super_admin = true`.

---

## Files Created / Modified

| Action | Path |
|---|---|
| Create | `src/components/realtime/use-admin-channels.ts` |
| Create | `src/components/admin/request-table.tsx` |
| Create | `src/components/admin/status-update-dialog.tsx` |
| Create | `src/components/admin/org-filter-tabs.tsx` |
| Modify | `src/app/(admin)/admin/page.tsx` |
| Modify | `src/server/actions/requests.ts` — add admin `updateAnyRequestStatus` |
| Modify | `src/server/actions/impersonation.ts` — export for use in banner |

---

## Steps

- [ ] **1. Add `updateAnyRequestStatus` to `src/server/actions/requests.ts`**

  Append this action to the existing file (do not replace existing actions):
  ```ts
  export async function updateAnyRequestStatus(
    requestId: string,
    toStatus: import("@prisma/client").RequestStatus,
  ) {
    const { userId } = await requireSuperAdmin();
    const { allTenantsRequests } = await import("@/lib/admin");
    await allTenantsRequests.updateStatus(requestId, toStatus, userId);
    // Fetch the request to get orgId for the Pusher broadcast.
    const req = await allTenantsRequests.byId(requestId);
    if (req) {
      await pusherServer.trigger(`private-org-${req.orgId}`, "request:status", {
        id:        requestId,
        status:    toStatus,
        updatedAt: new Date().toISOString(),
      });
    }
    revalidatePath("/admin");
  }
  ```

  Also add the missing import at the top of the file:
  ```ts
  import { requireSuperAdmin } from "@/lib/auth";
  ```

- [ ] **2. Write `src/components/realtime/use-admin-channels.ts`**
  ```ts
  "use client";

  import { useEffect } from "react";
  import { getPusherClient } from "@/lib/pusher-client";

  type AdminEvent = {
    type:  "created" | "status";
    orgId: string;
    data:  Record<string, unknown>;
  };

  export function useAdminChannels(
    orgIds: string[],
    onEvent: (event: AdminEvent) => void,
  ) {
    useEffect(() => {
      if (orgIds.length === 0) return;
      const pusher = getPusherClient();

      for (const id of orgIds) {
        const ch = pusher.subscribe(`private-org-${id}`);
        ch.bind("request:created", (data: unknown) =>
          onEvent({ type: "created", orgId: id, data: data as Record<string, unknown> }),
        );
        ch.bind("request:status", (data: unknown) =>
          onEvent({ type: "status", orgId: id, data: data as Record<string, unknown> }),
        );
      }

      return () => {
        for (const id of orgIds) {
          const ch = pusher.channel(`private-org-${id}`);
          if (ch) ch.unbind_all();
          pusher.unsubscribe(`private-org-${id}`);
        }
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [orgIds.join(",")]);
  }
  ```

- [ ] **3. Write `src/components/admin/status-update-dialog.tsx`**
  ```tsx
  "use client";

  import { useState } from "react";
  import { toast } from "sonner";
  import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
  } from "@/components/ui/dialog";
  import { Button } from "@/components/ui/button";
  import {
    Select,
    SelectTrigger,
    SelectValue,
    SelectContent,
    SelectItem,
  } from "@/components/ui/select";
  import { updateAnyRequestStatus } from "@/server/actions/requests";
  import type { RequestStatus } from "@prisma/client";

  const STATUS_OPTIONS: { value: RequestStatus; label: string }[] = [
    { value: "PENDING",     label: "New (Pending)" },
    { value: "IN_PROGRESS", label: "In Progress" },
    { value: "BLOCKED",     label: "Blocked / Reviewing" },
    { value: "DONE",        label: "Done" },
    { value: "CANCELLED",   label: "Cancelled" },
  ];

  export function StatusUpdateDialog({
    requestId,
    currentStatus,
    open,
    onOpenChange,
  }: {
    requestId:    string;
    currentStatus: RequestStatus;
    open:         boolean;
    onOpenChange: (v: boolean) => void;
  }) {
    const [selected, setSelected] = useState<RequestStatus>(currentStatus);
    const [saving, setSaving]     = useState(false);

    const handleSave = async () => {
      setSaving(true);
      try {
        await updateAnyRequestStatus(requestId, selected);
        toast.success("Status updated");
        onOpenChange(false);
      } catch {
        toast.error("Failed to update status");
      } finally {
        setSaving(false);
      }
    };

    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Update request status</DialogTitle>
          </DialogHeader>
          <Select
            value={selected}
            onValueChange={(v) => setSelected(v as RequestStatus)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }
  ```

- [ ] **4. Write `src/components/admin/org-filter-tabs.tsx`**
  ```tsx
  "use client";

  type Props = {
    orgs:     { id: string; name: string }[];
    selected: string | null;
    onChange: (orgId: string | null) => void;
  };

  export function OrgFilterTabs({ orgs, selected, onChange }: Props) {
    return (
      <div className="flex items-center gap-1 bg-muted/50 rounded-lg p-1 w-fit mb-6">
        <button
          onClick={() => onChange(null)}
          className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
            selected === null
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          All
        </button>
        {orgs.map(({ id, name }) => (
          <button
            key={id}
            onClick={() => onChange(id)}
            className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
              selected === id
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {name}
          </button>
        ))}
      </div>
    );
  }
  ```

- [ ] **5. Write `src/components/admin/request-table.tsx`**
  ```tsx
  "use client";

  import { useState } from "react";
  import { StatusBadge } from "@/components/requests/status-badge";
  import { StatusUpdateDialog } from "./status-update-dialog";
  import { OrgFilterTabs } from "./org-filter-tabs";
  import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
  } from "@/components/ui/table";
  import { Button } from "@/components/ui/button";
  import type { RequestStatus, RequestCategory } from "@prisma/client";

  type Row = {
    id:               string;
    orgId:            string;
    orgName:          string;
    title:            string;
    category:         RequestCategory;
    status:           RequestStatus;
    createdAt:        string;
    linearIdentifier: string | null;
  };

  type Org = { id: string; name: string };

  export function RequestTable({
    rows,
    orgs,
  }: {
    rows: Row[];
    orgs: Org[];
  }) {
    const [orgFilter, setOrgFilter] = useState<string | null>(null);
    const [dialogFor, setDialogFor] = useState<Row | null>(null);

    const filtered = orgFilter
      ? rows.filter((r) => r.orgId === orgFilter)
      : rows;

    return (
      <div>
        <OrgFilterTabs orgs={orgs} selected={orgFilter} onChange={setOrgFilter} />

        {/* Desktop table */}
        <div className="hidden md:block rounded-lg border overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead>Org</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Linear</TableHead>
                <TableHead>Created</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-medium max-w-xs truncate">
                    {row.title}
                  </TableCell>
                  <TableCell data-testid="row-org">{row.orgName}</TableCell>
                  <TableCell className="text-muted-foreground text-sm">
                    {row.category}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={row.status} />
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {row.linearIdentifier ?? "—"}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {new Date(row.createdAt).toLocaleDateString()}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setDialogFor(row)}
                    >
                      Update
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {filtered.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={7}
                    className="text-center text-muted-foreground py-12"
                  >
                    No requests found.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        {/* Mobile cards */}
        <div className="md:hidden space-y-3">
          {filtered.map((row) => (
            <div key={row.id} className="border rounded-lg p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium text-sm">{row.title}</p>
                <StatusBadge status={row.status} />
              </div>
              <p className="text-xs text-muted-foreground" data-testid="row-org">
                {row.orgName}
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDialogFor(row)}
                className="w-full"
              >
                Update status
              </Button>
            </div>
          ))}
        </div>

        {dialogFor && (
          <StatusUpdateDialog
            requestId={dialogFor.id}
            currentStatus={dialogFor.status}
            open={!!dialogFor}
            onOpenChange={(v) => !v && setDialogFor(null)}
          />
        )}
      </div>
    );
  }
  ```

- [ ] **6. Replace `src/app/(admin)/admin/page.tsx`** with the real implementation

  We need org names. Since we don't have an Org table (Clerk owns that), we derive names from the seed env vars and hardcode for the two test orgs:
  ```tsx
  import { requireSuperAdmin } from "@/lib/auth";
  import { allTenantsRequests } from "@/lib/admin";
  import { RequestTable } from "@/components/admin/request-table";
  import { startImpersonationAction } from "@/server/actions/impersonation";

  const KNOWN_ORGS = [
    { id: process.env.SEED_ACME_ORG_ID   ?? "", name: "Acme Inc." },
    { id: process.env.SEED_GLOBEX_ORG_ID ?? "", name: "Globex Corp." },
  ].filter((o) => o.id);

  function orgName(orgId: string) {
    return KNOWN_ORGS.find((o) => o.id === orgId)?.name ?? orgId;
  }

  export default async function AdminPage() {
    await requireSuperAdmin();
    const requests = await allTenantsRequests.list();

    const rows = requests.map((r) => ({
      id:               r.id,
      orgId:            r.orgId,
      orgName:          orgName(r.orgId),
      title:            r.title,
      category:         r.category,
      status:           r.status,
      createdAt:        r.createdAt.toISOString(),
      linearIdentifier: r.linearIdentifier,
    }));

    return (
      <div className="px-6 py-8 max-w-6xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-lg font-semibold">Admin — All Requests</h1>
          <div className="flex gap-2">
            {KNOWN_ORGS.map((org) => (
              <form key={org.id} action={startImpersonationAction.bind(null, org.id)}>
                <button
                  type="submit"
                  className="text-xs px-2.5 py-1 border rounded-md hover:bg-muted transition-colors"
                >
                  View as {org.name}
                </button>
              </form>
            ))}
          </div>
        </div>
        <RequestTable rows={rows} orgs={KNOWN_ORGS} />
      </div>
    );
  }
  ```

- [ ] **7. Verify admin dashboard**
  - Sign in as `super@laddco.test` → `/admin` shows all requests from both orgs.
  - Filter to "Acme Inc." → only Acme rows visible.
  - Click "Update" on a row → status dialog opens → save → row status badge changes.
  - Click "View as Acme Inc." → amber impersonation banner appears.
  - Click "Stop viewing" → banner disappears.

- [ ] **8. Commit**
  ```bash
  git add src/components/admin/ src/components/realtime/use-admin-channels.ts \
          src/app/\(admin\)/admin/page.tsx src/server/actions/requests.ts
  git commit -m "feat: admin dashboard — cross-tenant table, org filter, manual status updates, impersonation"
  ```

---

## Playwright note
`admin-cross-tenant.spec.ts` (Phase 12) asserts that the super-admin sees requests from all orgs and that the org filter correctly narrows the table. Relies on `data-testid="row-org"` added to table cells.

---

- [ ] **Phase 10 complete** ✓