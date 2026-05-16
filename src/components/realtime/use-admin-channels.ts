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
