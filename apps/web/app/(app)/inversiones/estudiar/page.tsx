import { formatDate, formatPct, formatPrice, LP, label } from "@agencyos/core";
import { getPortfolio } from "@agencyos/modules/invest/queries";
import { STUDYABLE_KINDS, type StudyView, studyAsset } from "@agencyos/modules/invest/study";
import { Badge, BlockCard, Button, Card, EmptyState, PriceLine } from "@agencyos/ui";
import {
  BookOpen,
  ChartLine,
  Compass,
  Download,
  ExternalLink,
  Lightbulb,
  Newspaper,
  Ruler,
  Scale,
  Search,
  Sparkles,
  Target,
  TrendingUp,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { InvestHeader } from "@/components/invest/invest-header";
import { investCtx, KindChip } from "@/components/invest/server";
import { StudyFollowButton } from "@/components/invest/study-follow";

export const metadata = { title: "Estudiar un activo" };

type SP = { activo?: string; tipo?: string; simbolo?: string; moneda?: string };

/** Accesos rápidos a activos muy seguidos (se estudian con datos reales; no se guarda nada). */
const POPULAR = [
  { tipo: "crypto", simbolo: "BTC", text: "Bitcoin" },
  { tipo: "crypto", simbolo: "ETH", text: "Ethereum" },
  { tipo: "etf", simbolo: "SPY", text: "S&P 500 (SPY)" },
  { tipo: "etf", simbolo: "QQQ", text: "Nasdaq (QQQ)" },
  { tipo: "cedear", simbolo: "AAPL", text: "Apple (CEDEAR)" },
  { tipo: "stock_ar", simbolo: "GGAL", text: "Galicia" },
  { tipo: "stock_ar", simbolo: "YPFD", text: "YPF" },
  { tipo: "bond", simbolo: "AL30", text: "Bono AL30" },
] as const;

const MOOD_TONE = { up_strong: "success", up: "success", flat: "neutral", down: "danger", down_strong: "danger", unknown: "neutral" } as const;
const FACT_TONE = { good: "text-success", bad: "text-danger", neutral: "text-text" } as const;
const LEVEL_TONE = { success: "text-success", danger: "text-danger", muted: "text-text-muted" } as const;

const qs = (p: Record<string, string | undefined>) => {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (v) u.set(k, v);
  return u.toString();
};

/** Las variaciones del estudio vienen como fracción (−0,09 = −9 %). */
const pctText = (f: number | null) => formatPct(f === null ? null : f * 100, { sign: true });
const pctTone = (n: number | null) => (n === null || n === 0 ? "text-text-muted" : n > 0 ? "text-success" : "text-danger");

export default async function EstudiarPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await investCtx();
  const sp = await searchParams;
  const asked = !!(sp.activo || sp.simbolo);

  const [pf, result] = await Promise.all([
    getPortfolio(ctx),
    asked
      ? studyAsset(ctx, sp).then(
          (v) => ({ ok: true as const, v }),
          (e: { code?: string; message?: string }) => {
            if (e.code === "NOT_FOUND") notFound();
            if (e.code === "VALIDATION") return { ok: false as const, message: e.message ?? "Revisá el símbolo" };
            throw e;
          },
        )
      : Promise.resolve(null),
  ]);

  const mine = [...pf.holdings, ...pf.watch].filter((a) => STUDYABLE_KINDS.includes(a.kind as never));
  const v = result?.ok ? result.v : null;
  const kind = v?.asset.kind ?? (sp.tipo && STUDYABLE_KINDS.includes(sp.tipo as never) ? sp.tipo : "crypto");
  const params = v ? (v.asset.id ? { activo: v.asset.id } : { tipo: v.asset.kind, simbolo: v.asset.symbol, moneda: v.asset.currency }) : null;

  return (
    <div className="mx-auto max-w-5xl">
      <InvestHeader
        active="estudiar"
        title={v ? (v.asset.name ? `${v.asset.symbol} · ${v.asset.name}` : v.asset.symbol) : "Estudiar un activo"}
        description={
          v ? (
            <span className="flex flex-wrap items-center gap-2">
              <KindChip kind={v.asset.kind} />
              <span>En {v.asset.currency === "ARS" ? "pesos" : "dólares"}</span>
              {v.asset.id ? <span>· {v.asset.watch ? "Lo estás siguiendo" : "Lo tenés"}</span> : <span>· No lo tenés</span>}
            </span>
          ) : (
            "Cripto, CEDEARs, acciones, ETFs y bonos: qué está pasando, por qué sube o baja, qué conviene mirar y qué significa cada número."
          )
        }
        actions={
          v && params ? (
            <>
              {v.asset.id ? (
                <Button asChild variant="secondary">
                  <Link href={`/inversiones/activos/${v.asset.id}`}>Ver mi activo</Link>
                </Button>
              ) : (
                <StudyFollowButton kind={v.asset.kind} symbol={v.asset.symbol} name={v.asset.name} currency={v.asset.currency} />
              )}
              <Button asChild variant="ghost">
                <a href={`/inversiones/estudiar/pdf?${qs(params)}`} download>
                  <Download className="size-4" aria-hidden />
                  Descargar PDF
                </a>
              </Button>
            </>
          ) : null
        }
      />

      <SearchForm
        key={v ? `${v.asset.kind}-${v.asset.symbol}-${v.asset.currency}` : `${sp.tipo ?? ""}-${sp.simbolo ?? ""}`}
        kind={kind}
        symbol={v?.asset.symbol ?? sp.simbolo ?? ""}
        currency={v?.asset.currency ?? sp.moneda ?? ""}
        error={result && !result.ok ? result.message : undefined}
      />

      {mine.length || !v ? (
        <nav aria-label="Atajos para estudiar" className="mb-5 flex flex-col gap-2">
          {mine.length ? (
            <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 [scrollbar-width:none]">
              <span className="shrink-0 text-[12px] text-text-muted">Los tuyos:</span>
              {mine.map((a) => (
                <Chip key={a.id} href={`/inversiones/estudiar?activo=${a.id}`} active={v?.asset.id === a.id}>
                  {a.symbol}
                </Chip>
              ))}
            </div>
          ) : null}
          {!v ? (
            <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 [scrollbar-width:none]">
              <span className="shrink-0 text-[12px] text-text-muted">Muy seguidos:</span>
              {POPULAR.map((p) => (
                <Chip key={`${p.tipo}-${p.simbolo}`} href={`/inversiones/estudiar?${qs({ tipo: p.tipo, simbolo: p.simbolo })}`}>
                  {p.text}
                </Chip>
              ))}
            </div>
          ) : null}
        </nav>
      ) : null}

      {v ? (
        <Study v={v} />
      ) : (
        <Card>
          <EmptyState
            icon={<Compass />}
            title="Elegí qué querés estudiar"
            description="Escribí el símbolo (BTC, AAPL, GGAL, SPY, AL30…) o tocá uno de los tuyos. Te explicamos cómo viene, por qué se movió, cómo le fue frente al mercado, qué noticias hubo, qué números mirar y qué conviene según tu plan. No necesitás tenerlo: se estudia sin guardarlo."
          />
        </Card>
      )}
    </div>
  );
}

function Chip({ href, active, children }: { href: string; active?: boolean; children: ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full border px-3 text-[13px] md:min-h-8 ${
        active ? "border-accent bg-accent-soft text-accent" : "border-border bg-surface text-text hover:border-border-strong"
      }`}
    >
      {children}
    </Link>
  );
}

function SearchForm({ kind, symbol, currency, error }: { kind: string; symbol: string; currency: string; error?: string }) {
  const control =
    "h-10 w-full rounded-[var(--radius-control)] border border-border bg-bg-elevated px-3 text-base md:text-sm focus:outline-none focus:border-accent focus:ring-[3px] focus:ring-accent/20";
  return (
    <form action="/inversiones/estudiar" className="mb-4 flex flex-col gap-2" role="search" aria-label="Estudiar un activo">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-[180px_1fr_190px_auto]">
        <select
          name="tipo"
          defaultValue={kind}
          aria-label="Tipo de activo"
          className={`select-chevron appearance-none bg-[length:16px] bg-[right_10px_center] bg-no-repeat pr-9 ${control}`}
        >
          {STUDYABLE_KINDS.map((k) => (
            <option key={k} value={k}>
              {label(LP.investKind, k)}
            </option>
          ))}
        </select>
        <select
          name="moneda"
          defaultValue={currency}
          aria-label="Moneda"
          className={`select-chevron appearance-none bg-[length:16px] bg-[right_10px_center] bg-no-repeat pr-9 md:order-3 ${control}`}
        >
          <option value="">Moneda habitual</option>
          <option value="ARS">En pesos</option>
          <option value="USD">En dólares</option>
        </select>
        <input
          name="simbolo"
          defaultValue={symbol}
          placeholder="Símbolo: BTC, AAPL, GGAL, SPY…"
          aria-label="Símbolo"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "simbolo-error" : undefined}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          required
          maxLength={20}
          className={`col-span-2 md:order-2 md:col-span-1 ${control} ${error ? "border-danger" : ""}`}
        />
        <Button type="submit" variant="primary" className="col-span-2 md:order-4 md:col-span-1">
          <Search className="size-4" aria-hidden />
          Estudiar
        </Button>
      </div>
      {error ? (
        <p id="simbolo-error" role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      ) : (
        <p className="text-[12px] text-text-faint">
          Moneda habitual: cripto, ETFs y acciones de EE. UU. en dólares; CEDEARs, acciones argentinas y bonos en pesos.
        </p>
      )}
    </form>
  );
}

function Study({ v }: { v: StudyView }) {
  const s = v.study;
  const cur = v.asset.currency;
  const fmt = (n: number) => formatPrice(String(n), cur);
  const points = v.series.map((p) => ({ day: p.day, value: p.close }));
  const lines = [
    { label: "Media de 50 días", values: s.lines.sma50, color: "var(--accent-2)" },
    { label: "Media de 200 días", values: s.lines.sma200, color: "var(--text-muted)", dashed: true },
  ].filter((l) => l.values.some((x) => x !== null));
  const refs = s.levels.filter((l) => ["target", "stop", "buy"].includes(l.key)).map((l) => ({ label: l.label, value: l.value, tone: l.tone }));

  return (
    <div className="flex flex-col gap-5">
      <Card className="flex flex-col gap-3 p-4 md:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={MOOD_TONE[s.mood.level]}>{s.mood.label}</Badge>
          {s.last !== null ? (
            <span className="font-mono text-[13px] tabular-nums text-text-muted">
              Último precio {fmt(s.last)}
              {s.to ? ` · ${formatDate(s.to)}` : ""}
            </span>
          ) : null}
        </div>
        <p className="text-[17px] font-medium leading-snug md:text-[19px]">{s.headline}</p>
        {s.changes.length ? (
          <ul className="grid grid-cols-3 gap-2 md:grid-cols-6" aria-label="Variación del precio">
            {s.changes.map((c) => (
              <li key={c.key} className="flex flex-col rounded-[var(--radius-control)] bg-surface-2 px-2.5 py-2">
                <span className="text-[11px] text-text-muted">{c.label}</span>
                <span className={`font-mono text-[14px] font-medium tabular-nums ${pctTone(c.pct)}`}>{pctText(c.pct)}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>

      {v.missing.length || v.offline || !s.enough ? (
        <Card className="border-warning/40 bg-warning-soft/40 p-4 text-[13px] leading-relaxed">
          {v.offline
            ? "Sin conexión a las fuentes de mercado: el estudio usa solo los precios guardados en AGENCYOS."
            : v.missing.length
              ? `No respondieron: ${v.missing.join(", ")}. El estudio sigue con lo que hay; probá de nuevo en un rato.`
              : null}{" "}
          {!s.enough && s.points ? `Con ${s.points} precios el análisis es parcial: hacen falta al menos 30 días para medir tendencia y riesgo.` : null}
        </Card>
      ) : null}

      {points.length >= 2 ? (
        <BlockCard icon={<ChartLine />} title="Cómo viene el precio">
          <PriceLine points={points} lines={lines} refs={refs} format={fmt} label={`Precio de ${v.asset.symbol} en ${cur === "ARS" ? "pesos" : "dólares"}`} />
          <p className="mt-3 text-[12px] text-text-faint">
            Las medias móviles muestran la tendencia sin el ruido diario: si el precio está arriba de la de 200 días, la tendencia larga es de suba.
          </p>
        </BlockCard>
      ) : null}

      <div className={`grid gap-5 ${s.happening.length && s.why.length ? "md:grid-cols-2" : ""}`}>
        {s.happening.length ? (
          <BlockCard icon={<Sparkles />} title="Qué está pasando">
            <Bullets items={s.happening} />
          </BlockCard>
        ) : null}
        {s.why.length ? (
          <BlockCard icon={<Scale />} title="Por qué se mueve">
            <Bullets items={s.why} />
          </BlockCard>
        ) : null}
      </div>

      {s.moves.length ? (
        <BlockCard icon={<TrendingUp />} title="Los días que más se movió">
          <ul className="flex flex-col divide-y divide-border">
            {s.moves.map((m) => (
              <li key={m.day} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-mono text-[13px] tabular-nums text-text-muted">{formatDate(m.day)}</span>
                  <span className={`font-mono text-[15px] font-semibold tabular-nums ${pctTone(m.pct)}`}>{pctText(m.pct)}</span>
                  {m.benchPct !== null && v.benchLabel ? (
                    <span className="text-[12px] text-text-muted">
                      {v.benchLabel}: {pctText(m.benchPct)}
                    </span>
                  ) : null}
                </div>
                <p className="text-[14px] leading-relaxed">{m.note}</p>
                {m.news.length ? (
                  <ul className="flex flex-col gap-1">
                    {m.news.map((n) => (
                      <li key={n.url} className="text-[13px]">
                        <NewsLink n={n} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[12px] text-text-faint">No encontramos noticias de ese día.</p>
                )}
              </li>
            ))}
          </ul>
        </BlockCard>
      ) : null}

      {s.facts.length ? (
        <BlockCard icon={<Ruler />} title="Los números, explicados">
          <ul className="grid gap-3 md:grid-cols-2">
            {s.facts.map((f) => (
              <li key={f.key} className="rounded-[var(--radius-control)] border border-border p-3">
                <p className="text-[12px] text-text-muted">{f.label}</p>
                <p className={`text-[15px] font-medium ${FACT_TONE[f.tone]}`}>{f.value}</p>
                <details className="mt-1 text-[13px] text-text-muted">
                  <summary className="cursor-pointer py-1 text-accent">¿Qué significa?</summary>
                  <p className="leading-relaxed">{f.meaning}</p>
                </details>
              </li>
            ))}
          </ul>
        </BlockCard>
      ) : null}

      {s.pros.length || s.cons.length ? (
        <div className="grid gap-5 md:grid-cols-2">
          <BlockCard icon={<TrendingUp />} title="A favor">
            {s.pros.length ? <Bullets items={s.pros} tone="success" /> : <p className="text-[13px] text-text-muted">Hoy no hay señales claras a favor.</p>}
          </BlockCard>
          <BlockCard icon={<TrendingUp className="rotate-180" />} title="En contra">
            {s.cons.length ? <Bullets items={s.cons} tone="danger" /> : <p className="text-[13px] text-text-muted">Hoy no hay señales claras en contra.</p>}
          </BlockCard>
        </div>
      ) : null}

      {s.levels.length ? (
        <BlockCard icon={<Target />} title="Precios para mirar">
          <ul className="flex flex-col divide-y divide-border">
            {s.levels.map((l) => (
              <li key={l.key} className="flex flex-col gap-0.5 py-2.5 first:pt-0 last:pb-0 md:flex-row md:items-baseline md:gap-4">
                <span className="flex items-baseline justify-between gap-3 md:w-64 md:shrink-0">
                  <span className="text-[13px] text-text-muted">{l.label}</span>
                  <span className={`font-mono text-[14px] font-medium tabular-nums ${LEVEL_TONE[l.tone]}`}>{fmt(l.value)}</span>
                </span>
                <span className="text-[13px] leading-relaxed">{l.text}</span>
              </li>
            ))}
          </ul>
        </BlockCard>
      ) : null}

      {s.advice.length ? (
        <BlockCard icon={<Lightbulb />} title="¿Qué conviene?">
          <ul className="grid gap-3 md:grid-cols-2">
            {s.advice.map((a) => (
              <li key={a.title} className="rounded-[var(--radius-control)] bg-surface-2 p-3">
                <p className="text-[13px] font-semibold">{a.title}</p>
                <p className="mt-1 text-[14px] leading-relaxed">{a.text}</p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[12px] text-text-faint">
            Es una explicación con datos públicos para que decidas vos; no es una recomendación de inversión. Ninguna señal garantiza lo que va a pasar.
          </p>
        </BlockCard>
      ) : null}

      {s.position.length ? (
        <BlockCard icon={<Wallet />} title={v.asset.watch ? "Tu plan" : "Tu posición"}>
          <Bullets items={s.position} />
        </BlockCard>
      ) : null}

      {v.news.length ? (
        <BlockCard icon={<Newspaper />} title="Noticias recientes">
          <ul className="flex flex-col gap-2.5">
            {v.news.map((n) => (
              <li key={n.url} className="text-[14px] leading-snug">
                <NewsLink n={n} />
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[12px] text-text-faint">Titulares de Google Noticias. Se abren en el sitio de cada medio.</p>
        </BlockCard>
      ) : null}

      <BlockCard icon={<BookOpen />} title="Para aprender">
        <dl className="grid gap-x-6 gap-y-3 md:grid-cols-2">
          {s.glossary.map((g) => (
            <div key={g.term}>
              <dt className="text-[13px] font-semibold">{g.term}</dt>
              <dd className="text-[13px] leading-relaxed text-text-muted">{g.text}</dd>
            </div>
          ))}
        </dl>
      </BlockCard>

      <p className="pb-4 text-[12px] text-text-faint">
        Precios: {v.source.url ? <ExternalA href={v.source.url}>{v.source.label}</ExternalA> : v.source.label}
        {s.from && s.to ? ` · del ${formatDate(s.from)} al ${formatDate(s.to)} (${s.points} días)` : ""}
        {v.benchLabel ? ` · comparado con ${v.benchLabel}` : ""}.
      </p>
    </div>
  );
}

function Bullets({ items, tone }: { items: string[]; tone?: "success" | "danger" }) {
  const dot = tone === "success" ? "bg-success" : tone === "danger" ? "bg-danger" : "bg-text-faint";
  return (
    <ul className="flex flex-col gap-2.5">
      {items.map((t) => (
        <li key={t} className="flex gap-2.5 text-[14px] leading-relaxed">
          <span aria-hidden className={`mt-2 size-1.5 shrink-0 rounded-full ${dot}`} />
          <span>{t}</span>
        </li>
      ))}
    </ul>
  );
}

function ExternalA({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-accent underline-offset-2 hover:underline">
      {children}
    </a>
  );
}

function NewsLink({ n }: { n: StudyView["news"][number] }) {
  return (
    <span className="flex flex-col gap-0.5">
      <a
        href={n.url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-start gap-1 text-text underline-offset-2 hover:text-accent hover:underline"
      >
        <span>{n.title}</span>
        <ExternalLink className="mt-0.5 size-3.5 shrink-0 text-text-faint" aria-hidden />
        <span className="sr-only">(se abre en otra pestaña)</span>
      </a>
      <span className="text-[12px] text-text-faint">{[n.source, n.day ? formatDate(n.day) : null].filter(Boolean).join(" · ")}</span>
    </span>
  );
}
