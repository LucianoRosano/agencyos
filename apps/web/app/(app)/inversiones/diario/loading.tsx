import { BlockSkeleton, HeaderSkeleton, LoadingShell, StatsSkeleton } from "@agencyos/ui";

export default function Loading() {
  return (
    <LoadingShell label="Cargando el diario" className="max-w-6xl">
      <HeaderSkeleton actions={0} tabs={10} />
      <StatsSkeleton count={4} />
      <BlockSkeleton rows={6} className="mt-5" />
    </LoadingShell>
  );
}
