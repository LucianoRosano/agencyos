import { BlockSkeleton, HeaderSkeleton, LoadingShell, StatsSkeleton } from "@agencyos/ui";

export default function Loading() {
  return (
    <LoadingShell label="Cargando el análisis" className="max-w-6xl">
      <HeaderSkeleton actions={1} tabs={10} />
      <StatsSkeleton count={3} />
      <StatsSkeleton count={4} />
      <BlockSkeleton rows={8} className="mt-5" />
    </LoadingShell>
  );
}
