"use client";

import { Button } from "@agencyos/ui";
import { Eye } from "lucide-react";
import { useRouter } from "next/navigation";
import { createAssetAction } from "@/app/(app)/inversiones/actions";
import { useAction } from "@/components/use-action";

/** Guarda en «Siguiendo» un activo que estudiaste sin tenerlo (con precio automático). */
export function StudyFollowButton({ kind, symbol, name, currency }: { kind: string; symbol: string; name: string | null; currency: string }) {
  const { pending, exec } = useAction();
  const router = useRouter();
  return (
    <Button
      variant="secondary"
      loading={pending}
      onClick={() => {
        const fd = new FormData();
        fd.set("kind", kind);
        fd.set("symbol", symbol);
        if (name) fd.set("name", name);
        fd.set("currency", currency);
        fd.set("watch", "on");
        fd.set("autoPrice", "on");
        exec(() => createAssetAction(null, fd), {
          success: `${symbol} quedó en «Siguiendo»`,
          onDone: (row) => {
            const id = (row as { id?: string } | null)?.id;
            router.push(id ? `/inversiones/activos/${id}` : "/inversiones");
          },
        });
      }}
    >
      <Eye className="size-4" aria-hidden />
      Seguir este activo
    </Button>
  );
}
