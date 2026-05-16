"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { startImpersonationAction } from "@/server/actions/impersonation";

export function ImpersonationButton({
  orgId,
  orgName,
}: {
  orgId:   string;
  orgName: string;
}) {
  const [pending, startTransition] = useTransition();

  return (
    <button
      disabled={pending}
      onClick={() => {
        startTransition(async () => {
          await startImpersonationAction(orgId);
          toast.success(`Viewing as ${orgName}`);
        });
      }}
      className="text-xs px-2.5 py-1 border rounded-md hover:bg-muted transition-colors disabled:opacity-50"
    >
      View as {orgName}
    </button>
  );
}
