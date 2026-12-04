import { BlockSkeleton, HeaderSkeleton, LoadingShell, StatsSkeleton } from "@agencyos/ui";

export default function Loading() {
  return (
    <LoadingShell label="Cargando el activo" className="max-w-5xl">
      <HeaderSkeleton actions={2} description />
      <StatsSkeleton count={4} />
      <div className="mt-5 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <BlockSkeleton rows={5} />
        <BlockSkeleton rows={5} />
      </div>
    </LoadingShell>
  );
}
