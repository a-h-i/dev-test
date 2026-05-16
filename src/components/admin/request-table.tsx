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
import type { RequestStatus, RequestCategory } from "@/generated/prisma/client";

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
