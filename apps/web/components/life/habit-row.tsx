import type { HabitView } from "@agencyos/modules/life/queries";
import { Flame } from "lucide-react";
import Link from "next/link";
import { HabitCheck, HabitCounter } from "./habit-controls";

const pct = (n: number | null) => (n === null ? "—" : `${Math.round(n * 100)} %`);

/** Un hábito para marcar hoy: tilde o cantidad, nombre, cada cuánto, racha y cumplimiento del mes. */
export function HabitRow({ h }: { h: HabitView }) {
  const s = h.stats;
  const week = s.heat.slice(-7);
  return (
    <li className="flex items-center gap-3 py-2.5">
      {h.kind === "count" ? null : <HabitCheck id={h.id} name={h.name} done={s.doneToday} />}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Link href={`/vida/habitos/${h.id}`} className={`truncate text-[15px] font-medium hover:text-accent ${s.doneToday ? "text-text-muted" : ""}`}>
          {h.name}
        </Link>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-text-muted">
          <span>{h.scheduleText}</span>
          {s.streak > 0 ? (
            <span className="inline-flex items-center gap-0.5 text-warning">
              <Flame className="size-3.5" aria-hidden />
              {s.streak} {s.streak === 1 ? s.unit.replace(/s$/, "") : s.unit}
            </span>
          ) : null}
          {h.schedule === "weekly" ? (
            <span>
              {s.weekCount}/{h.timesPerWeek} esta semana
            </span>
          ) : s.rate30 === null ? (
            <span>Recién empieza</span>
          ) : (
            <span>{pct(s.rate30)} en 30 días</span>
          )}
        </span>
      </div>
      <span className="hidden items-center gap-1 sm:flex" role="img" aria-label="Últimos 7 días">
        {week.map((d) => (
          <span
            key={d.day}
            className={`size-2.5 rounded-full ${d.done ? "bg-success" : d.due ? "bg-border-strong" : "bg-border/50"}`}
            title={d.day.split("-").reverse().join("/")}
          />
        ))}
      </span>
      {h.kind === "count" ? <HabitCounter id={h.id} name={h.name} value={s.todayValue} target={Number(h.target ?? 1)} unit={h.unit} /> : null}
    </li>
  );
}

/** Mapa de calor de las últimas 12 semanas (columnas = semanas, filas = lunes a domingo). */
export function HabitHeatmap({ h }: { h: HabitView }) {
  const heat = h.stats.heat;
  // Alinear al lunes: rellenar al principio hasta que el primer día caiga en su fila.
  const first = heat[0]?.day ?? "";
  const dow = first ? (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7 : 0;
  const cells: ((typeof heat)[number] | null)[] = [...Array.from({ length: dow }, () => null), ...heat];
  const weeks: ((typeof heat)[number] | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const done = heat.filter((d) => d.done).length;
  return (
    <figure className="flex flex-col gap-2">
      <div className="flex gap-1 overflow-hidden" role="img" aria-label={`Últimas 12 semanas: lo hiciste ${done} días`}>
        <div className="mr-1 flex flex-col gap-1 text-[10px] leading-3 text-text-faint" aria-hidden>
          {["L", "M", "M", "J", "V", "S", "D"].map((d, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: letras fijas de los días
            <span key={i} className="h-3">
              {d}
            </span>
          ))}
        </div>
        {weeks.map((w) => (
          <div key={w.find((c) => c)?.day ?? "x"} className="flex flex-col gap-1">
            {w.map((c, i) =>
              c ? (
                <span
                  key={c.day}
                  title={`${c.day.split("-").reverse().join("/")}${c.done ? ": hecho" : ""}`}
                  className={`size-3 rounded-[3px] ${c.done ? "bg-success" : c.due ? "bg-surface-2 ring-1 ring-border ring-inset" : "bg-transparent"}`}
                />
              ) : (
                // biome-ignore lint/suspicious/noArrayIndexKey: relleno vacío al principio
                <span key={`pad-${i}`} className="size-3" />
              ),
            )}
          </div>
        ))}
      </div>
      <figcaption className="text-[12px] text-text-muted">
        Últimas 12 semanas: {done} {done === 1 ? "día" : "días"} hecho. Verde = hecho; con borde = tocaba.
      </figcaption>
    </figure>
  );
}
