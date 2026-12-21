"use client";

import { Button, EmptyState } from "@agencyos/ui";
import { TriangleAlert } from "lucide-react";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <EmptyState
      icon={<TriangleAlert />}
      title="Algo salió mal al cargar esta pantalla"
      description="Podés reintentar; si persiste, escribile a quien te dio acceso al portal."
      action={<Button onClick={reset}>Reintentar</Button>}
    />
  );
}
