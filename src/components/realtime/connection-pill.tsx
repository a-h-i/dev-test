"use client";
import type { ConnectionStatus } from "./use-org-channel";

const config: Record<ConnectionStatus, { label: string; dot: string; pill: string }> = {
  connecting:   { label: "Connecting…",   dot: "bg-muted-foreground/60", pill: "bg-muted text-muted-foreground" },
  connected:    { label: "Live",          dot: "bg-emerald-500",          pill: "bg-emerald-50 text-emerald-700" },
  reconnecting: { label: "Reconnecting…", dot: "bg-amber-500",            pill: "bg-amber-50 text-amber-700" },
  unavailable:  { label: "Offline",       dot: "bg-amber-500",            pill: "bg-amber-50 text-amber-700" },
  failed:       { label: "Disconnected",  dot: "bg-rose-500",             pill: "bg-rose-50 text-rose-700" },
};

export function ConnectionPill({ status }: { status: ConnectionStatus }) {
  const { label, dot, pill } = config[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${pill}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  );
}
