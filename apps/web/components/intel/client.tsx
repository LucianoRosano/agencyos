"use client";

import { Button, Sheet } from "@agencyos/ui";
import { Bookmark, BookmarkCheck, EyeOff, Lightbulb, RefreshCw, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { dismissIntelAction, intelToOpportunityAction, refreshIntelAction, saveIntelAction, saveIntelSettingsAction } from "@/app/(app)/inteligencia/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { TextAreaField } from "@/components/fields";
import { Trigger } from "@/components/life/form-bits";
import { useAction } from "@/components/use-action";
import { toast } from "@/lib/toast";

export function RefreshIntelButton({ channel }: { channel?: string }) {
  const router = useRouter();
  const { exec, pending } = useAction();
  return (
    <Button
      variant="secondary"
      size="sm"
      loading={pending}
      onClick={() =>
        exec(() => refreshIntelAction(channel), {
          onDone: (n) => {
            toast.success(n ? `${n} novedad${n === 1 ? "" : "es"}` : "No hay novedades");
            router.refresh();
          },
        })
      }
    >
      <RefreshCw className="size-4" aria-hidden />
      Actualizar ahora
    </Button>
  );
}

export function IntelTopicsSheet({ keywords, topics }: { keywords: string[]; topics: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title="Tus temas"
      description="Las noticias que los mencionan suben en la lista. Los temas a seguir arman el canal «Tus temas»."
      trigger={<Trigger variant="secondary">Tus temas</Trigger>}
    >
      <ActionForm action={saveIntelSettingsAction} successMessage="Temas guardados" onSuccess={() => setOpen(false)}>
        <TextAreaField
          label="Palabras que te importan"
          name="keywords"
          rows={4}
          defaultValue={keywords.join("\n")}
          hint="Una por línea o separadas por coma (hasta 40). Ej.: papel, útiles escolares, WooCommerce, BCRA."
        />
        <TextAreaField
          label="Temas a seguir"
          name="topics"
          rows={3}
          defaultValue={topics.join("\n")}
          hint="Hasta 12. Se buscan en noticias todos los días. Ej.: industria editorial argentina, cosmética importada."
        />
        <SubmitButton>Guardar</SubmitButton>
      </ActionForm>
    </Sheet>
  );
}

export function IntelItemActions({ id, title, saved, dismissed }: { id: string; title: string; saved: boolean; dismissed: boolean }) {
  const router = useRouter();
  const { exec, pending } = useAction();
  return (
    <div className="flex flex-wrap gap-1">
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        aria-pressed={saved}
        onClick={() => exec(() => saveIntelAction(id, !saved), { success: saved ? "Quitada de guardadas" : "Guardada" })}
      >
        {saved ? <BookmarkCheck className="size-4" aria-hidden /> : <Bookmark className="size-4" aria-hidden />}
        {saved ? "Guardada" : "Guardar"}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={() =>
          exec(() => intelToOpportunityAction(id), {
            success: "Pasó a Oportunidades",
            onDone: (r) => router.push(`/central/oportunidades/${r.id}`),
          })
        }
      >
        <Lightbulb className="size-4" aria-hidden />
        Es una oportunidad
      </Button>
      {dismissed ? (
        <Button variant="ghost" size="sm" disabled={pending} onClick={() => exec(() => dismissIntelAction(id, false), { success: "Restaurada" })}>
          <Undo2 className="size-4" aria-hidden />
          Restaurar
        </Button>
      ) : (
        <Button
          variant="ghost"
          size="sm"
          disabled={pending}
          aria-label={`Descartar «${title}»`}
          onClick={() => exec(() => dismissIntelAction(id, true), { success: "Descartada", undo: () => dismissIntelAction(id, false) })}
        >
          <EyeOff className="size-4" aria-hidden />
          Descartar
        </Button>
      )}
    </div>
  );
}
