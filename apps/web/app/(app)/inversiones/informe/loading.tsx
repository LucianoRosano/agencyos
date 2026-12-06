import { BlockSkeleton, HeaderSkeleton, LoadingShell, StatsSkeleton } from "@agencyos/ui";

export default function Loading() {
  return (
    <LoadingShell label="Cargando el informe" className="max-w-6xl">
      <HeaderSkeleton actions={1} tabs={10} />
      <StatsSkeleton count={2} />
      <BlockSkeleton rows={6} className="mt-5" />
    </LoadingShell>
  );
}
