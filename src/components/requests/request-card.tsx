import { formatDistanceToNow } from "date-fns";
import { StatusBadge } from "./status-badge";
import type { RequestStatus, RequestCategory } from "@/generated/prisma/client";

const CATEGORY_LABELS: Record<RequestCategory, string> = {
  BUG:      "Bug Report",
  FEATURE:  "Feature Request",
  QUESTION: "Question",
  OTHER:    "Other",
};

type Props = {
  id: string;
  title: string;
  category: RequestCategory;
  description: string;
  status: RequestStatus;
  createdAt: string;
  linearIdentifier: string | null;
};

export function RequestCard({
  id,
  title,
  category,
  description,
  status,
  createdAt,
  linearIdentifier,
}: Props) {
  const date = new Date(createdAt);

  const day   = date.getDate();
  const month = date.toLocaleString("en-GB", { month: "long" });
  const year  = date.getFullYear();
  const time  = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
  const dateLabel = `${day} ${month}, ${year}, ${time}`;

  return (
    <article
      className="bg-card border border-border rounded-lg p-4 flex flex-col gap-3
                 hover:shadow-sm transition-shadow cursor-pointer"
      data-request-id={id}
    >
      {/* Date + avatar */}
      <div className="flex items-center justify-between">
        <time className="text-xs text-muted-foreground">{dateLabel}</time>
        <div className="w-7 h-7 rounded-full bg-muted flex items-center justify-center text-xs font-medium text-muted-foreground">
          ?
        </div>
      </div>

      {/* Title */}
      <h3 className="font-semibold text-sm leading-snug line-clamp-2">
        {title}
        {linearIdentifier && (
          <span className="ml-2 text-xs font-normal text-muted-foreground">
            {linearIdentifier}
          </span>
        )}
      </h3>

      {/* Category */}
      <p className="text-xs text-muted-foreground">{CATEGORY_LABELS[category]}</p>

      {/* Description excerpt */}
      <p className="text-xs text-muted-foreground line-clamp-2 flex-1">{description}</p>

      {/* Footer */}
      <div className="flex items-center justify-between pt-1 border-t border-border">
        <StatusBadge status={status} />
        <span className="text-xs text-muted-foreground">
          {formatDistanceToNow(date, { addSuffix: true })}
        </span>
      </div>
    </article>
  );
}
