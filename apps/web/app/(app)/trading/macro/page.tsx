import { NEWS_FEEDS } from "@agencyos/modules/trading/providers";
import { macroView, newsView } from "@agencyos/modules/trading/queries";
import { BlockCard, cn, Sparkline } from "@agencyos/ui";
import { CalendarDays, Landmark, Newspaper } from "lucide-react";
import Link from "next/link";
import { fmtAt, fmtNum } from "@/components/trading/fmt";
import { TradingHeader } from "@/components/trading/header";
import { tradingCtx } from "@/components/trading/server";

export const metadata = { title: "Macro y noticias" };

const CATEGORY_LABEL: Record<string, string> = {
  monetaria: "Política monetaria",
  discurso: "Discursos",
  macro: "Macro",
  regulacion: "Regulación",
  otros: "Otros",
};
const SOURCE_LABEL: Record<string, string> = Object.fromEntries(NEWS_FEEDS.map((f) => [f.source, f.label]));
const ddmmyyyy = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;

export default async function MacroPage({ searchParams }: { searchParams: Promise<{ cat?: string }> }) {
  const ctx = await tradingCtx();
  const sp = await searchParams;
  const cat = sp.cat && sp.cat in CATEGORY_LABEL ? sp.cat : undefined;
  const [m, n] = await Promise.all([macroView(ctx), newsView(ctx, { category: cat, limit: 80 })]);
  const pill = (active: boolean) =>
    cn(
      "inline-flex min-h-11 items-center rounded-full border px-3 text-[13px]",
      active ? "border-accent bg-accent-soft text-text" : "border-border text-text-muted hover:text-text",
    );
  const total = n.counts.reduce((s, c) => s + c.n, 0);
  return (
    <div className="mx-auto max-w-[1400px]">
      <TradingHeader
        active="macro"
        title="Macro y noticias"
        description="Datos oficiales de la economía de EE. UU. (FRED, Reserva Federal de St. Louis) y comunicados de bancos centrales por RSS. Hechos publicados, sin interpretación automática."
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <BlockCard icon={<Landmark />} title="Indicadores">
          {m.series.some((s) => s.last) ? (
            <ul className="flex flex-col divide-y divide-border">
              {m.series.map((s) => (
                <li key={s.code} className="flex flex-col gap-1 py-3">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="min-w-0 flex-1 text-sm font-medium text-text">{s.label}</span>
                    <span className="font-mono text-sm tabular-nums text-text">
                      {s.last?.value == null ? "—" : `${fmtNum(s.last.value, s.unit === "miles" ? 0 : 2)} ${s.unit}`}
                    </span>
                  </div>
                  <Sparkline values={s.history.map((h) => h.value).filter((v): v is number => v != null)} />
                  <p className="text-[12px] text-text-muted">
                    {s.last ? `Dato de ${ddmmyyyy(s.last.day)}` : "Sin datos"}
                    {s.prev?.value != null ? ` · anterior ${fmtNum(s.prev.value, s.unit === "miles" ? 0 : 2)} ${s.unit} (${ddmmyyyy(s.prev.day)})` : ""} ·{" "}
                    {s.country} · {s.currency} · serie {s.code}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-text-muted">Todavía no se descargaron los indicadores. El proceso diario los trae de FRED.</p>
          )}
          <p className="mt-3 text-[12px] text-text-muted">
            {m.fetchedAt ? `Última descarga: ${fmtAt(m.fetchedAt)}. ` : ""}La fecha es la del período que mide el dato, no la de su publicación.
          </p>
        </BlockCard>

        <BlockCard icon={<CalendarDays />} title="Calendario económico">
          <p className="text-sm text-text">No disponible todavía.</p>
          <p className="mt-2 text-sm text-text-muted">
            Las previsiones (consenso) y la hora exacta de cada publicación vienen de proveedores pagos o con licencia que no permite mostrarlos en otra
            plataforma. No se inventan ni se copian de sitios sin autorización. Mientras tanto: los datos publicados están a la izquierda y los comunicados de
            bancos centrales, abajo.
          </p>
          <p className="mt-2 text-[12px] text-text-muted">Opciones para habilitarlo y sus costos: ver Datos y la documentación de fuentes.</p>
        </BlockCard>

        <BlockCard icon={<Newspaper />} title={`Comunicados de bancos centrales (${total})`} className="lg:col-span-2">
          <nav aria-label="Categoría" className="mb-3 flex flex-wrap gap-2">
            <Link href="/trading/macro" className={pill(!cat)} aria-current={!cat ? "page" : undefined}>
              Todas
            </Link>
            {n.counts.map((c) => (
              <Link
                key={c.category}
                href={`/trading/macro?cat=${c.category}`}
                className={pill(cat === c.category)}
                aria-current={cat === c.category ? "page" : undefined}
              >
                {CATEGORY_LABEL[c.category] ?? c.category} <span className="ml-1 text-text-faint">{c.n}</span>
              </Link>
            ))}
          </nav>
          {n.items.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {n.items.map((it) => (
                <li key={it.id} className="flex flex-col py-2">
                  {it.url ? (
                    <a href={it.url} target="_blank" rel="noopener noreferrer" className="text-sm text-text hover:underline">
                      {it.title}
                    </a>
                  ) : (
                    <span className="text-sm text-text">{it.title}</span>
                  )}
                  <span className="text-[12px] text-text-muted">
                    {SOURCE_LABEL[it.source] ?? it.source} · {CATEGORY_LABEL[it.category] ?? it.category} ·{" "}
                    {it.publishedAt ? fmtAt(it.publishedAt) : "sin fecha"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-text-muted">Sin comunicados descargados todavía. El proceso de noticias los trae de los RSS oficiales.</p>
          )}
          <p className="mt-3 text-[12px] text-text-muted">
            Fuentes: RSS oficiales de la Reserva Federal y del BCE (solo el título y el enlace). La categoría sale de palabras del título, no de una
            interpretación. Reuters, Bloomberg y Financial Times requieren licencias pagas: no están conectados.
          </p>
        </BlockCard>
      </div>
    </div>
  );
}
