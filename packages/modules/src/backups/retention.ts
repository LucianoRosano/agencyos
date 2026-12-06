/**
 * Retención de las copias de la app (como el backup del servidor): las últimas 7 diarias, la más nueva de cada una de
 * las últimas 4 semanas y la más nueva de cada uno de los últimos 12 meses. De las pedidas a mano se guardan las 5
 * más nuevas. Puro: recibe las copias con su día (AAAA-MM-DD, hora de Argentina) y devuelve los ids a borrar.
 */
export type CopyForRetention = { id: string; kind: "auto" | "manual"; day: string; createdAt: Date };

export const KEEP = { daily: 7, weekly: 4, monthly: 12, manual: 5 } as const;

/** Semana ISO («2026-W49») de un día AAAA-MM-DD. */
export function isoWeek(day: string): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  const dow = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dow);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function copiesToDelete(copies: CopyForRetention[]): string[] {
  const keep = new Set<string>();
  const byNewest = [...copies].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const autos = byNewest.filter((c) => c.kind === "auto");
  const pick = (key: (c: CopyForRetention) => string, n: number) => {
    const seen = new Set<string>();
    for (const c of autos) {
      const k = key(c);
      if (seen.has(k)) continue;
      seen.add(k);
      keep.add(c.id);
      if (seen.size >= n) break;
    }
  };
  pick((c) => c.day, KEEP.daily);
  pick((c) => isoWeek(c.day), KEEP.weekly);
  pick((c) => c.day.slice(0, 7), KEEP.monthly);
  for (const c of byNewest.filter((x) => x.kind === "manual").slice(0, KEEP.manual)) keep.add(c.id);
  return copies.filter((c) => !keep.has(c.id)).map((c) => c.id);
}
