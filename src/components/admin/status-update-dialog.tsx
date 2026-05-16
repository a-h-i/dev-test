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
import type { RequestStatus } from "@/generated/prisma/client";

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
  requestId:     string;
  currentStatus: RequestStatus;
  open:          boolean;
  onOpenChange:  (v: boolean) => void;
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
