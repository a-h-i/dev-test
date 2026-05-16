"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { getPusherClient } from "@/lib/pusher-client";

export type ConnectionStatus =
  | "connecting"
  | "connected"
  | "unavailable"
  | "reconnecting"
  | "failed";

export type RequestCreatedEvent = {
  id:               string;
  title:            string;
  category:         string;
  status:           string;
  createdAt:        string;
  linearIdentifier: string | null;
};

export type RequestStatusEvent = {
  id:        string;
  status:    string;
  updatedAt: string;
};

export function useOrgChannel(
  orgId: string | null,
  handlers: {
    onCreated?: (e: RequestCreatedEvent) => void;
    onStatus?:  (e: RequestStatusEvent)  => void;
  },
) {
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const handlersRef    = useRef(handlers);
  const wasConnectedRef = useRef(false);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!orgId) return;
    const pusher = getPusherClient();

    const onStateChange = ({ current }: { current: string }) => {
      if (current === "connected") {
        wasConnectedRef.current = true;
        setStatus("connected");
      } else if (current === "unavailable") {
        setStatus("unavailable");
      } else if (current === "failed" || current === "disconnected") {
        if (wasConnectedRef.current) toast.error("Realtime connection lost");
        setStatus("failed");
      } else if (current === "connecting") {
        setStatus(pusher.connection.state === "connected" ? "reconnecting" : "connecting");
      }
    };
    pusher.connection.bind("state_change", onStateChange);
    onStateChange({ current: pusher.connection.state });

    const channel = pusher.subscribe(`private-org-${orgId}`);

    const handleCreated = (e: RequestCreatedEvent) => handlersRef.current.onCreated?.(e);
    const handleStatus  = (e: RequestStatusEvent)  => handlersRef.current.onStatus?.(e);
    channel.bind("request:created", handleCreated);
    channel.bind("request:status",  handleStatus);

    return () => {
      channel.unbind("request:created", handleCreated);
      channel.unbind("request:status",  handleStatus);
      pusher.unsubscribe(`private-org-${orgId}`);
      pusher.connection.unbind("state_change", onStateChange);
    };
  }, [orgId]);

  return { status };
}
