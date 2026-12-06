import { BlockSkeleton, HeaderSkeleton, LoadingShell, StatsSkeleton } from "@agencyos/ui";

export default function Loading() {
  return (
    <LoadingShell label="Estudiando el activo: buscando precios, comparaciones y noticias" className="max-w-5xl">
      <HeaderSkeleton actions={1} tabs={10} />
      <BlockSkeleton rows={2} />
      <StatsSkeleton count={4} />
      <BlockSkeleton rows={5} className="mt-5" />
      <BlockSkeleton rows={4} className="mt-5" />
    </LoadingShell>
  );
}
