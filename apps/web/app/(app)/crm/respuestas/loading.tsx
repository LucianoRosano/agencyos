import { CardGridSkeleton, HeaderSkeleton, LoadingShell } from "@agencyos/ui";

export default function Loading() {
  return (
    <LoadingShell label="Cargando respuestas rápidas" className="max-w-6xl">
      <HeaderSkeleton actions={1} tabs={4} />
      <CardGridSkeleton count={6} cols={2} height="h-44" />
    </LoadingShell>
  );
}
