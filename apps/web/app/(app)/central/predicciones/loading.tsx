import { BlockSkeleton, HeaderSkeleton, LoadingShell, StatsSkeleton } from "@agencyos/ui";

export default function Loading() {
  return (
    <LoadingShell label="Cargando las predicciones" className="max-w-6xl">
      <HeaderSkeleton actions={1} tabs={16} />
      <StatsSkeleton />
      <BlockSkeleton rows={4} className="mt-5" />
    </LoadingShell>
  );
}
