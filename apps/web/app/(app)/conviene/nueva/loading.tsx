import { BlockSkeleton, HeaderSkeleton, LoadingShell } from "@agencyos/ui";

export default function Loading() {
  return (
    <LoadingShell label="Cargando ¿Conviene?" className="max-w-6xl">
      <HeaderSkeleton actions={1} description />
      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <BlockSkeleton rows={6} />
        <BlockSkeleton rows={5} />
      </div>
    </LoadingShell>
  );
}
