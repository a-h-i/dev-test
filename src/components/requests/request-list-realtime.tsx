"use client";

import { useState } from "react";
import { useOrgChannel } from "@/components/realtime/use-org-channel";
import { ConnectionPill } from "@/components/realtime/connection-pill";
import { RequestGrid } from "./request-grid";
import type { RequestCategory, RequestStatus } from "@/generated/prisma/client";

type RequestRow = {
  id:               string;
  title:            string;
  category:         RequestCategory;
  description:      string;
  status:           RequestStatus;
  createdAt:        string;
  linearIdentifier: string | null;
};

export function RequestListRealtime({
  orgId,
  initial,
}: {
  orgId:   string;
  initial: RequestRow[];
}) {
  const [requests, setRequests] = useState<RequestRow[]>(initial);

  const { status } = useOrgChannel(orgId, {
    onCreated: (e) => {
      setRequests((prev) => {
        if (prev.some((r) => r.id === e.id)) return prev;
        return [
          {
            id:               e.id,
            title:            e.title,
            category:         e.category as RequestCategory,
            description:      "",
            status:           e.status as RequestStatus,
            createdAt:        e.createdAt,
            linearIdentifier: e.linearIdentifier,
          },
          ...prev,
        ];
      });
    },
    onStatus: (e) => {
      setRequests((prev) =>
        prev.map((r) =>
          r.id === e.id ? { ...r, status: e.status as RequestStatus } : r,
        ),
      );
    },
  });

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base font-semibold">All Requests</h2>
        <ConnectionPill status={status} />
      </div>
      <RequestGrid requests={requests} />
    </div>
  );
}
