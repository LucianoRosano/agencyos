"use client";

import { Button, cn, Input } from "@agencyos/ui";
import { Eye, EyeOff, Trash2 } from "lucide-react";
import { type Drawing, TOOL_BY_KIND } from "./drawing-geometry";

/** Lista de dibujos del activo: seleccionar, renombrar, cambiar color, mover de grupo, ocultar y borrar. */
export function DrawingsPanel({
  drawings,
  selectedId,
  onSelect,
  onRemove,
  onChange,
  onToggleGroup,
  instrument,
}: {
  drawings: Drawing[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onRemove: (id: string) => void;
  onChange: (id: string, patch: { hidden?: boolean; groupName?: string; label?: string; style?: Drawing["style"] }) => void;
  onToggleGroup: (group: string, hidden: boolean) => void;
  instrument: string;
}) {
  if (!drawings.length)
    return (
      <p className="rounded-[var(--radius-card)] border border-border bg-surface p-3 text-sm text-text-muted">
        No hay dibujos en este activo. Elegí una herramienta en «Dibujar…» y tocá el gráfico.
      </p>
    );
  const groups = [...new Set(drawings.map((d) => d.groupName))];
  return (
    <div className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-border bg-surface p-2" data-instrument={instrument}>
      {groups.map((g) => {
        const items = drawings.filter((d) => d.groupName === g);
        const allHidden = items.every((d) => d.hidden);
        return (
          <section key={g} aria-label={`Grupo ${g}`}>
            <div className="flex items-center justify-between px-1">
              <h3 className="text-[12px] font-semibold text-text-muted">{g}</h3>
              <Button size="sm" variant="ghost" onClick={() => onToggleGroup(g, !allHidden)}>
                {allHidden ? "Mostrar grupo" : "Ocultar grupo"}
              </Button>
            </div>
            <ul className="flex flex-col gap-1">
              {items.map((d) => {
                const sel = d.id === selectedId;
                return (
                  <li key={d.id} className={cn("rounded-md border px-2 py-1", sel ? "border-accent/60 bg-accent/5" : "border-transparent")}>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        className="min-h-11 min-w-0 flex-1 truncate text-left text-[13px]"
                        onClick={() => onSelect(sel ? null : d.id)}
                        aria-pressed={sel}
                      >
                        {d.label || d.style.text || TOOL_BY_KIND.get(d.kind)?.label}
                        {d.tf ? <span className="ml-1 text-[11px] text-text-faint">({d.tf})</span> : null}
                      </button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={d.hidden ? "Mostrar dibujo" : "Ocultar dibujo"}
                        onClick={() => onChange(d.id, { hidden: !d.hidden })}
                      >
                        {d.hidden ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                      </Button>
                      <Button size="icon" variant="ghost" aria-label="Borrar dibujo" onClick={() => onRemove(d.id)}>
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    </div>
                    {sel ? (
                      <div className="grid grid-cols-[1fr_auto] gap-2 pb-2">
                        <label className="flex flex-col gap-1 text-[11px] text-text-muted">
                          Nombre
                          <Input
                            defaultValue={d.label ?? ""}
                            className="h-10"
                            onBlur={(e) => e.target.value !== (d.label ?? "") && onChange(d.id, { label: e.target.value })}
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-[11px] text-text-muted">
                          Color
                          <input
                            type="color"
                            className="h-10 w-12 cursor-pointer rounded border border-border bg-transparent"
                            defaultValue={d.style.color ?? "#3b82f6"}
                            onChange={(e) => onChange(d.id, { style: { ...d.style, color: e.target.value } })}
                          />
                        </label>
                        <label className="col-span-2 flex flex-col gap-1 text-[11px] text-text-muted">
                          Grupo
                          <Input
                            defaultValue={d.groupName}
                            className="h-10"
                            onBlur={(e) => e.target.value.trim() && e.target.value !== d.groupName && onChange(d.id, { groupName: e.target.value.trim() })}
                          />
                        </label>
                        <p className="col-span-2 text-[11px] text-text-faint">Arrastrá los puntos en el gráfico para moverlo. Suprimir lo borra.</p>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
