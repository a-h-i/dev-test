"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { RequestCard } from "./request-card";
import { RequestsEmpty } from "./empty-state";
import type { RequestStatus, RequestCategory } from "@/generated/prisma/client";

type RequestRow = {
  id: string;
  title: string;
  category: RequestCategory;
  description: string;
  status: RequestStatus;
  createdAt: string;
  linearIdentifier: string | null;
};

type Tab = "ALL" | RequestStatus;

const TABS: { value: Tab; label: string }[] = [
  { value: "ALL",         label: "All" },
  { value: "PENDING",     label: "Submitted" },
  { value: "IN_PROGRESS", label: "In Progress" },
  { value: "BLOCKED",     label: "Reviewing" },
  { value: "DONE",        label: "Completed" },
];

export function RequestGrid({ requests }: { requests: RequestRow[] }) {
  const [activeTab, setActiveTab] = useState<Tab>("ALL");
  const [search, setSearch] = useState("");

  const filtered = requests.filter((r) => {
    const matchesTab = activeTab === "ALL" || r.status === activeTab;
    const matchesSearch =
      !search ||
      r.title.toLowerCase().includes(search.toLowerCase()) ||
      r.description.toLowerCase().includes(search.toLowerCase());
    return matchesTab && matchesSearch;
  });

  return (
    <div>
      {/* Tab bar + search row */}
      <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
        <div className="flex items-center gap-1 bg-muted/50 rounded-lg p-1">
          {TABS.map(({ value, label }) => {
            const count =
              value === "ALL"
                ? requests.length
                : requests.filter((r) => r.status === value).length;
            return (
              <button
                key={value}
                onClick={() => setActiveTab(value)}
                className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                  activeTab === value
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
                {count > 0 && (
                  <span className="ml-1.5 text-xs opacity-60">{count}</span>
                )}
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <input
            type="search"
            placeholder="Search…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 w-52 rounded-lg border border-input bg-background pl-8 pr-3 py-1
                       text-sm placeholder:text-muted-foreground
                       focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
      </div>

      {/* Card grid or empty state */}
      {filtered.length === 0 ? (
        <RequestsEmpty />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((r) => (
            <RequestCard key={r.id} {...r} />
          ))}
        </div>
      )}
    </div>
  );
}
