import { BlockSkeleton, HeaderSkeleton, LoadingShell, StatsSkeleton } from "@agencyos/ui";

export default function Loading() {
  return (
    <LoadingShell label="Cargando las candidatas" className="max-w-6xl">
      <HeaderSkeleton actions={1} description />
      <BlockSkeleton rows={4} />
      <StatsSkeleton count={4} />
      <BlockSkeleton rows={8} className="mt-5" />
    </LoadingShell>
  );
}
