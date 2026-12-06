import { BlockSkeleton, HeaderSkeleton, LoadingShell, StatsSkeleton } from "@agencyos/ui";

export default function Loading() {
  return (
    <LoadingShell label="Cargando las estrategias" className="max-w-6xl">
      <HeaderSkeleton actions={0} tabs={10} />
      <StatsSkeleton count={3} />
      <BlockSkeleton rows={5} className="mt-5" />
    </LoadingShell>
  );
}
