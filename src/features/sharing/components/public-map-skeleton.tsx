import { Skeleton } from "@/shared/components/ui/skeleton";

export function PublicMapSkeleton() {
  return (
    <div role="status" aria-label="Loading map" className="flex flex-col gap-8">
      <div className="flex items-center gap-4">
        <Skeleton className="size-16 rounded-full md:size-20" />
        <Skeleton className="h-9 w-64" />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Skeleton className="mx-auto aspect-[1436/1600] w-full max-w-xl rounded-card" />
        <Skeleton className="h-96 rounded-card" />
      </div>
    </div>
  );
}
