import { LIFE_AREA_COLORS, LIFE_AREAS, LP } from "@agencyos/core";

/** Rueda de la vida: radar de 8 áreas (1 a 10). `prev` dibuja el mes anterior punteado para comparar. */
export function Wheel({ scores, prev }: { scores: Record<string, number>; prev?: Record<string, number> | null }) {
  const n = LIFE_AREAS.length;
  const R = 100;
  const pt = (i: number, v: number, clamp = true) => {
    const a = (Math.PI * 2 * i) / n - Math.PI / 2;
    const r = ((clamp ? Math.max(0, Math.min(10, v)) : v) / 10) * R;
    return [Math.cos(a) * r, Math.sin(a) * r] as const;
  };
  const poly = (s: Record<string, number>) =>
    LIFE_AREAS.map((a, i) => pt(i, s[a] ?? 0))
      .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
      .join(" ");
  const desc = LIFE_AREAS.map((a) => `${LP.lifeArea[a]} ${scores[a] ?? "—"}`).join(", ");
  return (
    <figure className="flex flex-col items-center gap-3 md:flex-row md:items-center md:gap-6">
      <svg viewBox="-150 -125 300 250" className="h-auto w-full max-w-[320px]" role="img" aria-label={`Rueda de la vida: ${desc}`}>
        {[2, 4, 6, 8, 10].map((v) => (
          <polygon
            key={v}
            points={LIFE_AREAS.map((_, i) =>
              pt(i, v)
                .map((c) => c.toFixed(1))
                .join(","),
            ).join(" ")}
            fill="none"
            stroke="var(--border)"
            strokeWidth={v === 10 ? 1.2 : 0.8}
          />
        ))}
        {LIFE_AREAS.map((a, i) => {
          const [x, y] = pt(i, 10);
          return <line key={a} x1={0} y1={0} x2={x} y2={y} stroke="var(--border)" strokeWidth={0.8} />;
        })}
        {prev ? <polygon points={poly(prev)} fill="none" stroke="var(--text-faint)" strokeWidth={1.2} strokeDasharray="4 3" /> : null}
        <polygon
          points={poly(scores)}
          fill="color-mix(in oklab, var(--accent) 22%, transparent)"
          stroke="var(--accent)"
          strokeWidth={2}
          strokeLinejoin="round"
        />
        {LIFE_AREAS.map((a, i) => {
          const [x, y] = pt(i, scores[a] ?? 0);
          return <circle key={a} cx={x} cy={y} r={3.5} fill={LIFE_AREA_COLORS[a]} />;
        })}
        {LIFE_AREAS.map((a, i) => {
          const [x, y] = pt(i, 12.2, false);
          const anchor = Math.abs(x) < 5 ? "middle" : x > 0 ? "start" : "end";
          return (
            <text key={a} x={x} y={y + 4} textAnchor={anchor} fontSize={10.5} fill="var(--text-muted)">
              {LP.lifeArea[a].split(" y ")[0]}
            </text>
          );
        })}
      </svg>
      <figcaption className="sr-only">{desc}</figcaption>
      <ul className="grid w-full grid-cols-2 gap-x-4 gap-y-1.5 text-[13px] md:w-auto md:grid-cols-1" aria-hidden>
        {LIFE_AREAS.map((a) => {
          const v = scores[a];
          const d = prev && typeof prev[a] === "number" && typeof v === "number" ? v - (prev[a] as number) : 0;
          return (
            <li key={a} className="flex items-center gap-2">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: LIFE_AREA_COLORS[a] }} />
              <span className="min-w-0 flex-1 truncate text-text-muted">{LP.lifeArea[a]}</span>
              <span className="font-mono font-semibold tabular-nums">{v ?? "—"}</span>
              {d ? <span className={`font-mono text-[11px] tabular-nums ${d > 0 ? "text-success" : "text-danger"}`}>{d > 0 ? `+${d}` : d}</span> : null}
            </li>
          );
        })}
      </ul>
    </figure>
  );
}
