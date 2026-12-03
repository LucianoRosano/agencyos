import { Skeleton } from "@agencyos/ui";

export default function Loading() {
  return (
    <div role="status" className="loading-shell mx-auto flex max-w-4xl flex-col gap-4" aria-busy="true" aria-label="Cargando los documentos">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-9 w-56" />
      <Skeleton className="h-4 w-full max-w-xl" />
      <Skeleton className="h-36" />
      {["a", "b", "c", "d"].map((k) => (
        <Skeleton key={k} className="h-24" />
      ))}
    </div>
  );
}
