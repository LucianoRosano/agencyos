import { BlockSkeleton, HeaderSkeleton, LoadingShell } from "@agencyos/ui";

export default function Loading() {
  return (
    <LoadingShell label="Cargando" className="max-w-5xl">
      <HeaderSkeleton actions={1} tabs={18} />
      <BlockSkeleton rows={5} />
      <BlockSkeleton rows={3} className="mt-5" />
    </LoadingShell>
  );
}
