import { Skeleton } from "@agencyos/ui";

export default function Loading() {
  return (
    <div role="status" className="loading-shell mx-auto flex max-w-6xl flex-col gap-4" aria-busy="true" aria-label="Leyendo el documento">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-9 w-72" />
      <Skeleton className="h-4 w-64" />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex flex-col gap-5">
          <Skeleton className="h-48" />
          <Skeleton className="h-28" />
          <Skeleton className="h-72" />
        </div>
        <div className="flex flex-col gap-5">
          <Skeleton className="h-64" />
          <Skeleton className="h-48" />
        </div>
      </div>
    </div>
  );
}
