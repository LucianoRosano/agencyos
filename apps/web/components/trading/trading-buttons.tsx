"use client";

import { Button } from "@agencyos/ui";
import { Power, Trash2 } from "lucide-react";
import {
  deleteSeriesAction,
  restoreSeriesAction,
  restoreTradingAction,
  setKillSwitchAction,
  setModeAction,
  toggleAlertAction,
  trashTradingAction,
} from "@/app/(app)/trading/actions";
import { useAction } from "@/components/use-action";

type TrashType = Parameters<typeof trashTradingAction>[0];

/** Mandar a la papelera (con confirmación y «Deshacer»). */
export function TrashButton({ type, id, what, compact }: { type: TrashType; id: string; what: string; compact?: boolean }) {
  const { exec, pending } = useAction();
  return (
    <Button
      size="sm"
      variant="ghost"
      loading={pending}
      aria-label={`Eliminar ${what}`}
      onClick={() => {
        if (!confirm(`¿Eliminar ${what}? Va a la papelera.`)) return;
        exec(() => trashTradingAction(type, id), { success: "Enviado a la papelera", undo: () => restoreTradingAction(type, id) });
      }}
    >
      <Trash2 />
      {compact ? null : "Eliminar"}
    </Button>
  );
}

export function DeleteSeriesButton({ id, label }: { id: string; label: string }) {
  const { exec, pending } = useAction();
  return (
    <Button
      size="sm"
      variant="ghost"
      loading={pending}
      aria-label={`Eliminar la serie ${label}`}
      onClick={() => {
        if (!confirm(`¿Eliminar la serie «${label}»? Va a la papelera.`)) return;
        exec(() => deleteSeriesAction(id), { success: "Serie eliminada", undo: () => restoreSeriesAction(id) });
      }}
    >
      <Trash2 /> Eliminar
    </Button>
  );
}

/** Freno de emergencia: activarlo cancela las órdenes simuladas pendientes y bloquea las nuevas. */
export function KillSwitchButton({ on }: { on: boolean }) {
  const { exec, pending } = useAction();
  return (
    <Button
      variant={on ? "secondary" : "danger"}
      loading={pending}
      onClick={() => {
        if (on) {
          if (!confirm("¿Desactivar el freno? Se vuelven a aceptar órdenes simuladas.")) return;
          exec(() => setKillSwitchAction(false), { success: "Freno desactivado" });
        } else {
          if (!confirm("¿Activar el freno de emergencia? Se cancelan las órdenes pendientes y no se aceptan nuevas.")) return;
          exec(() => setKillSwitchAction(true), { success: "Freno activado" });
        }
      }}
    >
      <Power /> {on ? "Desactivar freno" : "Activar freno de emergencia"}
    </Button>
  );
}

export function ModeButtons({ mode }: { mode: "analysis" | "paper" }) {
  const { exec, pending } = useAction();
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Modo de trading">
      {(
        [
          ["analysis", "Análisis (sin operar)"],
          ["paper", "Simulación (papel)"],
        ] as const
      ).map(([m, label]) => (
        <Button
          key={m}
          size="sm"
          variant={mode === m ? "primary" : "secondary"}
          aria-pressed={mode === m}
          disabled={pending}
          onClick={() => mode !== m && exec(() => setModeAction(m), { success: "Modo cambiado" })}
        >
          {label}
        </Button>
      ))}
      <Button size="sm" variant="secondary" disabled aria-disabled title="No existe: el sistema no ejecuta órdenes reales">
        En vivo (no disponible)
      </Button>
    </div>
  );
}

export function ToggleAlertButton({ id, active }: { id: string; active: boolean }) {
  const { exec, pending } = useAction();
  return (
    <Button
      size="sm"
      variant="ghost"
      loading={pending}
      onClick={() => exec(() => toggleAlertAction(id, !active), { success: active ? "Alerta pausada" : "Alerta activada" })}
    >
      {active ? "Pausar" : "Activar"}
    </Button>
  );
}
