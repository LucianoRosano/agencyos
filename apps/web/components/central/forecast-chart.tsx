/**
 * Historia y pronóstico con sus rangos (80 % y 95 %). SVG propio escalable; la alternativa textual va en la lista de
 * valores de la pantalla. Los rangos se dibujan siempre: un pronóstico sin rango parecería una certeza.
 */
export function ForecastChart({
  history,
  points,
  label,
}: {
  history: { month: string; value: number }[];
  points: { period: string; value: number; lo80: number; hi80: number; lo95: number; hi95: number }[];
  label: string;
}) {
  const W = 600;
  const H = 200;
  const pad = { l: 8, r: 8, t: 10, b: 22 };
  const n = history.length + points.length;
  if (n < 2) return null;
  const all = [...history.map((h) => h.value), ...points.flatMap((p) => [p.lo95, p.hi95])];
  const min = Math.min(0, ...all);
  const max = Math.max(...all, 1);
  const x = (i: number) => pad.l + (i / Math.max(1, n - 1)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min || 1)) * (H - pad.t - pad.b);
  const hi = history.length;
  const lastH = history.at(-1);
  const anchor = lastH ? [{ i: hi - 1, v: lastH.value }] : [];
  const band = (lo: "lo80" | "lo95", up: "hi80" | "hi95") => {
    const top = [...anchor.map((a) => `${x(a.i)},${y(a.v)}`), ...points.map((p, j) => `${x(hi + j)},${y(p[up])}`)];
    const bottom = [...points.map((p, j) => `${x(hi + j)},${y(p[lo])}`).reverse(), ...anchor.map((a) => `${x(a.i)},${y(a.v)}`)];
    return [...top, ...bottom].join(" ");
  };
  const histLine = history.map((h, i) => `${x(i)},${y(h.value)}`).join(" ");
  const fcLine = [...anchor.map((a) => `${x(a.i)},${y(a.v)}`), ...points.map((p, j) => `${x(hi + j)},${y(p.value)}`)].join(" ");
  const ticks = [0, Math.floor((n - 1) / 2), n - 1];
  const monthAt = (i: number) => (i < hi ? history[i]?.month : points[i - hi]?.period) ?? "";
  return (
    <figure className="w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-48 w-full md:h-56" role="img" aria-label={label} preserveAspectRatio="none">
        {min < 0 ? <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="var(--border)" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" /> : null}
        {points.length ? (
          <>
            <polygon points={band("lo95", "hi95")} fill="var(--accent)" opacity={0.1} />
            <polygon points={band("lo80", "hi80")} fill="var(--accent)" opacity={0.2} />
          </>
        ) : null}
        <polyline points={histLine} fill="none" stroke="var(--text)" strokeWidth={1.75} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        {points.length ? (
          <polyline points={fcLine} fill="none" stroke="var(--accent)" strokeWidth={1.75} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
        ) : null}
      </svg>
      <div className="relative mt-1 h-4 font-mono text-[11px] text-text-faint" aria-hidden>
        {[...new Set(ticks)].map((i, k) => (
          <span
            key={i}
            className="absolute"
            style={k === 0 ? { left: 0 } : k === ticks.length - 1 ? { right: 0 } : { left: `${(x(i) / W) * 100}%`, transform: "translateX(-50%)" }}
          >
            {monthAt(i)}
          </span>
        ))}
      </div>
      <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 bg-text" aria-hidden /> Real
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-accent" aria-hidden /> Estimado
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-3 rounded-sm bg-accent/30" aria-hidden /> Rango probable (80 % y 95 %)
        </span>
      </figcaption>
    </figure>
  );
}
