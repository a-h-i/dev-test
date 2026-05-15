import { cn } from "@/lib/utils";
import type { RequestStatus } from "@/generated/prisma/client";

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
