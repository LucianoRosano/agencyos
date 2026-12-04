import { BlockSkeleton, HeaderSkeleton, LoadingShell } from "@agencyos/ui";

export default function Loading() {
  return (
    <LoadingShell label="Cargando informes" className="max-w-6xl">
      <HeaderSkeleton description />
      <BlockSkeleton rows={3} />
      <div className="grid gap-3 md:grid-cols-3">
        <BlockSkeleton rows={3} />
        <BlockSkeleton rows={3} />
        <BlockSkeleton rows={3} />
      </div>
    </LoadingShell>
  );
}
