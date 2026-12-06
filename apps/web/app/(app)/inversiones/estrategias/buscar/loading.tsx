import { BlockSkeleton, HeaderSkeleton, LoadingShell } from "@agencyos/ui";

export default function Loading() {
  return (
    <LoadingShell label="Cargando" className="max-w-4xl">
      <HeaderSkeleton actions={0} description />
      <BlockSkeleton rows={8} />
    </LoadingShell>
  );
}
