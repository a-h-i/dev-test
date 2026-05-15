import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="px-6 py-8 max-w-lg mx-auto space-y-4">
      <Skeleton className="h-6 w-24" />
      <Skeleton className="h-4 w-80" />
      <div className="space-y-3 pt-4">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-28" />
      </div>
    </div>
  );
}