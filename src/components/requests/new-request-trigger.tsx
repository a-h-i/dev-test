"use client";

import { useState } from "react";
import { FileText, Plus } from "lucide-react";
import { NewRequestSheet } from "./new-request-sheet";

export function NewRequestTrigger() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex flex-col items-center gap-1 p-3 border border-border
                   rounded-lg bg-card hover:bg-muted/50 transition-colors w-28 cursor-pointer"
      >
        <div className="w-8 h-8 rounded bg-muted flex items-center justify-center relative">
          <FileText className="w-4 h-4 text-muted-foreground" />
          <Plus className="w-3 h-3 absolute -top-1 -right-1 text-foreground" />
        </div>
        <span className="text-xs font-medium">New Request</span>
      </button>

      <NewRequestSheet open={open} onOpenChange={setOpen} />
    </>
  );
}