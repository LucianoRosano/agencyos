import { QUALITY_LABEL, TF_LABEL, type TfKey } from "@agencyos/core/trading/candles";
import { PROVIDER_LABEL, type Provider } from "@agencyos/core/trading/catalog";
import { dataView } from "@agencyos/modules/trading/queries";
import { Badge, BlockCard, EmptyState } from "@agencyos/ui";
import { Database, FileUp, Newspaper, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { terminalHref } from "@/components/trading/bits";
import { CsvImport } from "@/components/trading/csv-import";
import { fmtAt, fmtNum, priceTypeLabel, providerLabel } from "@/components/trading/fmt";
import { TradingHeader } from "@/components/trading/header";
import { tradingCtx } from "@/components/trading/server";
import { DeleteSeriesButton } from "@/components/trading/trading-buttons";

export const metadata = { title: "Datos de trading" };

type Quality = { checkedAt?: string; bars?: number; counts?: Record<string, number>; hasVolume?: boolean; continuous?: boolean };

/** Qué ofrece cada proveedor de verdad (y qué no). Sin promesas: lo que no está conectado se dice. */
const PROVIDERS: { key: Provider | "cme" | "broker"; what: string; limits: string; status: "conectado" | "no_conectado" }[] = [
  {
    key: "binance",
    what: "Cripto contra USDT: velas de 1 segundo a 1 mes, volumen y volumen comprador, cotización con compra/venta.",
    limits: "Datos públicos del exchange, sin clave. Son precios de Binance, no un precio universal de la cripto.",
    status: "conectado",
  },
  {
    key: "frankfurter",
    what: "Forex: tipo de cambio de referencia diario del Banco Central Europeo (fijación ~16:00 CET).",
    limits: "No es un precio operado, no tiene compra/venta, máximos ni mínimos, ni datos intradía. Para intradía, importá CSV de tu broker.",
    status: "conectado",
  },
  {
    key: "fred",
    what: "Índices (S&P 500, Nasdaq, Dow), VIX, dólar amplio, rendimientos del Tesoro, petróleo y gas, datos macro.",
    limits: "Cierres diarios publicados con demora de 1 día hábil. Sin volumen ni rango intradiario.",
    status: "conectado",
  },
  {
    key: "csv",
    what: "Tus propias velas (broker o proveedor): cualquier mercado y temporalidad que traiga el archivo.",
    limits: "Se usan tal cual: no se completan huecos ni se inventan velas. La licencia de esos datos es la de tu proveedor.",
    status: "conectado",
  },
  {
    key: "cme",
    what: "Futuros de CME (ES, NQ, CL, GC…) en tiempo real, profundidad de mercado y operaciones (time & sales).",
    limits: "Requiere un proveedor con licencia de datos de CME (pago por bolsa). No está conectado: esos paneles no se muestran.",
    status: "no_conectado",
  },
  {
    key: "broker",
    what: "Cuentas, posiciones y órdenes de un broker (Interactive Brokers, Tradovate, MetaTrader 5…).",
    limits: "Sin conexión. La operación real está desactivada y no existe en el sistema.",
    status: "no_conectado",
  },
];

const PROV_NAME: Record<string, string> = {
  ...PROVIDER_LABEL,
  cme: "CME Group (datos de futuros con licencia)",
  broker: "Brokers",
};

export default async function TradingData() {
  const ctx = await tradingCtx();
  const d = await dataView(ctx);
  const own = d.series.filter((s) => s.provider === "csv");
  const pub = d.series.filter((s) => s.provider !== "csv");
  return (
    <div className="mx-auto max-w-[1400px]">
      <TradingHeader
        active="datos"
        title="Datos"
        description="De dónde sale cada dato, con qué demora y en qué estado está. Lo que no está conectado se dice; nunca se completan datos que faltan."
      />
      {d.providersDisabled ? (
        <p className="mb-4 rounded-[var(--radius-card)] border border-warning/30 bg-warning-soft p-3 text-sm text-warning">
          Las consultas a proveedores están apagadas en este entorno: solo se ven los datos ya guardados y los importados.
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <BlockCard icon={<ShieldCheck />} title="Fuentes" className="lg:col-span-2">
          <ul className="grid gap-3 md:grid-cols-2">
            {PROVIDERS.map((p) => (
              <li key={p.key} className="rounded-[var(--radius-control)] border border-border p-3">
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  <span className="font-medium text-text">{PROV_NAME[p.key] ?? p.key}</span>
                  {p.status === "conectado" ? <Badge tone="success">Conectado</Badge> : <Badge tone="neutral">No conectado</Badge>}
                </div>
                <p className="text-[13px] text-text">{p.what}</p>
                <p className="mt-1 text-[12px] text-text-muted">{p.limits}</p>
              </li>
            ))}
          </ul>
        </BlockCard>

        <BlockCard icon={<FileUp />} title="Importar velas (CSV)">
          <p className="mb-3 text-[13px] text-text-muted">
            Columnas reconocidas: fecha/hora, apertura, máximo, mínimo, cierre y, si están, volumen y volumen comprador. Separador coma, punto y coma o
            tabulación. Hasta 40 MB.
          </p>
          <CsvImport />
        </BlockCard>

        <BlockCard icon={<Database />} title={`Tus series importadas (${own.length})`}>
          {own.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {own.map((s) => {
                const q = s.quality as Quality | null;
                const issues = Object.entries(q?.counts ?? {}).filter(([, n]) => n > 0);
                return (
                  <li key={s.id} className="flex flex-col gap-1 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={terminalHref(`csv:${s.id}`, s.tf)} className="font-medium text-text hover:underline">
                        {s.label}
                      </Link>
                      <span className="text-[12px] text-text-muted">
                        {s.symbol} · {TF_LABEL[s.tf as TfKey] ?? s.tf}
                        {s.contract ? ` · contrato ${s.contract}` : ""}
                      </span>
                      <span className="ml-auto">
                        <DeleteSeriesButton id={s.id} label={s.label} />
                      </span>
                    </div>
                    <span className="text-[12px] text-text-muted">
                      {fmtNum(s.barCount, 0)} velas · {fmtAt(s.firstTs)} a {fmtAt(s.lastTs)} · {priceTypeLabel(s.priceType)}
                    </span>
                    {issues.length ? (
                      <span className="flex flex-wrap gap-1">
                        {issues.map(([k, n]) => (
                          <Badge key={k} tone="warning">
                            {QUALITY_LABEL[k as keyof typeof QUALITY_LABEL] ?? k}: {n}
                          </Badge>
                        ))}
                      </span>
                    ) : q ? (
                      <span className="text-[12px] text-success">Sin problemas detectados</span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState
              compact
              title="No importaste series"
              description="Con un CSV de tu broker tenés velas intradía de Forex o de un contrato de futuros concreto."
            />
          )}
        </BlockCard>

        <BlockCard icon={<Database />} title={`Series de proveedores guardadas (${pub.length})`} className="lg:col-span-2">
          {pub.length ? (
            <ul className="grid gap-x-6 divide-y divide-border md:grid-cols-2 md:divide-y-0">
              {pub.map((s) => {
                const q = s.quality as Quality | null;
                const issues = Object.values(q?.counts ?? {}).reduce((a, b) => a + b, 0);
                return (
                  <li key={s.id} className="flex flex-col gap-0.5 py-2 text-[13px] md:border-b md:border-border">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={terminalHref(`${s.provider}:${s.symbol}`, s.tf)} className="font-medium text-text hover:underline">
                        {s.label}
                      </Link>
                      <span className="text-text-muted">{TF_LABEL[s.tf as TfKey] ?? s.tf}</span>
                      <span className="ml-auto">
                        {s.lastError ? (
                          <Badge tone="danger">Error al consultar</Badge>
                        ) : issues ? (
                          <Badge tone="warning">{issues} avisos de calidad</Badge>
                        ) : (
                          <Badge tone="success">OK</Badge>
                        )}
                      </span>
                    </div>
                    <span className="text-[12px] text-text-muted">
                      {providerLabel(s.provider)} · {fmtNum(s.barCount, 0)} velas · hasta {fmtAt(s.lastTs)} · consultado {fmtAt(s.fetchedAt)}
                    </span>
                    {s.lastError ? <span className="text-[12px] text-danger">{s.lastError.slice(0, 160)}</span> : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-text-muted">Todavía no se guardó ninguna serie. Se traen la primera vez que abrís un activo en el terminal.</p>
          )}
        </BlockCard>

        <BlockCard icon={<Newspaper />} title="Macro, COT y comunicados" className="lg:col-span-2">
          <ul className="flex flex-col gap-1.5 text-[13px]">
            <li>
              <span className="text-text">Series macro (FRED):</span>{" "}
              <span className="text-text-muted">
                {fmtNum(d.macro?.n ?? 0, 0)} datos · última consulta {fmtAt(d.macro?.at ?? null)}
              </span>
            </li>
            <li>
              <span className="text-text">Posicionamiento COT (CFTC, oficial, semanal):</span>{" "}
              <span className="text-text-muted">
                {fmtNum(d.cot?.n ?? 0, 0)} registros · último informe {d.cot?.last ?? "—"} · consultado {fmtAt(d.cot?.at ?? null)}
              </span>
            </li>
            {d.news.length ? (
              d.news.map((n) => (
                <li key={n.source}>
                  <span className="text-text">Comunicados {n.source}:</span>{" "}
                  <span className="text-text-muted">
                    {n.n} · consultado {fmtAt(n.at)}
                  </span>
                </li>
              ))
            ) : (
              <li className="text-text-muted">Comunicados oficiales: todavía no se trajeron.</li>
            )}
          </ul>
          <p className="mt-3 text-[12px] text-text-muted">
            Las noticias son solo de fuentes oficiales con RSS público (bancos centrales, CFTC). Reuters, Bloomberg o FT requieren licencia paga: no están
            conectadas.
          </p>
        </BlockCard>
      </div>
    </div>
  );
}
