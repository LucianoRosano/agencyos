import { BlockSkeleton, HeaderSkeleton, LoadingShell, StatsSkeleton } from "@agencyos/ui";

export default function Loading() {
  return (
    <LoadingShell label="Cargando Inversiones" className="max-w-6xl">
      <HeaderSkeleton actions={2} tabs={10} />
      <StatsSkeleton count={4} />
      <BlockSkeleton rows={6} className="mt-5" />
      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <BlockSkeleton rows={4} />
        <BlockSkeleton rows={4} />
      </div>
    </LoadingShell>
  );
}
