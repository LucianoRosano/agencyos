"use client";

import { Button, Menu, MenuItem, MenuSeparator, Sheet } from "@agencyos/ui";
import { Eye, EyeOff, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  deleteStrategyAction,
  followStrategyAction,
  restoreStrategyAction,
  retestStrategyAction,
  updateStrategyAction,
} from "@/app/(app)/inversiones/estrategias/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { TextAreaField, TextField } from "@/components/fields";
import { useAction } from "@/components/use-action";

/** Seguir / dejar de seguir (el aviso diario depende de esto). */
export function FollowButton({ id, following }: { id: string; following: boolean }) {
  const { pending, exec } = useAction();
  return (
    <Button
      variant={following ? "secondary" : "primary"}
      loading={pending}
      aria-pressed={following}
      onClick={() =>
        exec(() => followStrategyAction(id, !following), {
          success: following ? "Ya no te avisamos de esta estrategia" : "Listo: te avisamos cuando diga comprar o vender",
        })
      }
    >
      {following ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
      {following ? "Dejar de seguir" : "Seguir y avisarme"}
    </Button>
  );
}

export function StrategyMenu({ id, name, notesMd, costPct }: { id: string; name: string; notesMd: string | null; costPct: number }) {
  const [edit, setEdit] = useState(false);
  const { exec, pending } = useAction();
  return (
    <>
      <Menu
        trigger={
          <Button variant="secondary" loading={pending} aria-label={`Más acciones de ${name}`}>
            Más
          </Button>
        }
      >
        <MenuItem icon={<Pencil />} onSelect={() => setEdit(true)}>
          Cambiar nombre, costo o notas
        </MenuItem>
        <MenuItem icon={<RefreshCw />} onSelect={() => exec(() => retestStrategyAction(id), { success: "Probada de nuevo con los datos de hoy" })}>
          Volver a probar
        </MenuItem>
        <MenuSeparator />
        <MenuItem
          danger
          icon={<Trash2 />}
          onSelect={() =>
            confirm(`¿Mandar «${name}» a la papelera? Dejamos de avisarte sus señales (la podés recuperar).`) &&
            exec(() => deleteStrategyAction(id), {
              success: "Estrategia en la papelera",
              undo: () => restoreStrategyAction(id),
              redirectTo: "/inversiones/estrategias",
            })
          }
        >
          Mandar a la papelera
        </MenuItem>
      </Menu>
      <Sheet open={edit} onOpenChange={setEdit} title="Cambiar la estrategia" description="Si cambiás el costo, se vuelve a probar con los datos de hoy.">
        <ActionForm action={updateStrategyAction.bind(null, id)} successMessage="Cambios guardados" onSuccess={() => setEdit(false)}>
          <TextField label="Nombre" name="name" defaultValue={name} required maxLength={80} />
          <TextField
            label="Costo por operación (%)"
            name="costPct"
            inputMode="decimal"
            defaultValue={String(costPct).replace(".", ",")}
            hint="Comisión + derechos + diferencia de precio, en cada compra y en cada venta."
          />
          <TextAreaField
            label="Notas"
            name="notesMd"
            defaultValue={notesMd ?? ""}
            rows={4}
            hint="Por qué la elegiste, en qué broker la operás, lo que quieras."
          />
          <SubmitButton>Guardar</SubmitButton>
        </ActionForm>
      </Sheet>
    </>
  );
}
