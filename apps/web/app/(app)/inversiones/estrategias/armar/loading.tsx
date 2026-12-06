import { BlockSkeleton, HeaderSkeleton, LoadingShell } from "@agencyos/ui";

export default function Loading() {
  return (
    <LoadingShell label="Cargando" className="max-w-6xl">
      <HeaderSkeleton actions={0} description />
      <BlockSkeleton rows={8} />
    </LoadingShell>
  );
}
