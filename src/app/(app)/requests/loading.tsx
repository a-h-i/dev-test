import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="px-6 py-8 max-w-7xl mx-auto">
      {/* Hero banner skeleton */}
      <Skeleton className="h-40 w-full rounded-xl mb-8" />

      {/* Create Request section skeleton */}
      <Skeleton className="h-5 w-36 mb-3" />
      <Skeleton className="h-24 w-28 rounded-lg mb-8" />

      {/* All Requests header */}
      <Skeleton className="h-5 w-32 mb-4" />

      {/* Filter tabs + search bar */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex gap-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-20 rounded-md" />
          ))}
        </div>
        <Skeleton className="h-9 w-52 rounded-lg" />
      </div>

      {/* Card grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-52 rounded-lg" />
        ))}
      </div>
    </div>
  );
}
