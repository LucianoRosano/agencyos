import { BlockSkeleton, CardGridSkeleton, HeaderSkeleton, LoadingShell } from "@agencyos/ui";

export default function Loading() {
  return (
    <LoadingShell label="Cargando" className="max-w-5xl">
      <HeaderSkeleton actions={2} tabs={6} />
      <CardGridSkeleton count={4} cols={4} height="h-32" />
      <BlockSkeleton rows={5} className="mt-5" />
    </LoadingShell>
  );
}
