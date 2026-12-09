import type { TfKey } from "@agencyos/core/trading/candles";
import type { ChartStyle, IndicatorCfg } from "./price-chart-types";

export type InstrumentOption = {
  key: string;
  label: string;
  kind: string;
  group: string;
  provider: string;
  tfs: TfKey[];
  hasVolume: boolean;
  hasRange: boolean;
  hasBuyVolume: boolean;
};
export type ChartCfg = { instrument: string; tf: TfKey; style: ChartStyle; log: boolean; compare: string[]; indicators: IndicatorCfg[] };
export type LayoutCfg = {
  grid: "1" | "2" | "4";
  sync: { symbol: boolean; tf: boolean; crosshair: boolean; range: boolean; drawings: boolean };
  charts: ChartCfg[];
  panels: ("lista" | "info" | "noticias" | "ordenes" | "indicadores")[];
  watchlistId: string | null;
};
export type SavedLayout = { id: string; name: string; isDefault: boolean; config: LayoutCfg };
export type IndicatorTemplate = { id: string; name: string; indicators: IndicatorCfg[] };

export const STYLE_LABEL: Record<ChartStyle, string> = {
  velas: "Velas",
  heikin: "Heikin Ashi",
  linea: "Línea",
  area: "Área",
  barras: "Barras OHLC",
  huecas: "Velas huecas",
};
export const COMPARE_COLORS = ["#f59e0b", "#a855f7", "#14b8a6"];
export const KIND_GROUP: Record<string, string> = {
  crypto: "Cripto",
  forex: "Forex",
  index: "Índices",
  rate: "Tasas",
  commodity: "Materias primas",
  future: "Futuros",
  stock: "Acciones",
  other: "Otros",
};

export const DEFAULT_CHART = (instrument: string): ChartCfg => ({
  instrument,
  tf: instrument.startsWith("binance:") ? "1h" : "1D",
  style: "velas",
  log: false,
  compare: [],
  indicators: [
    { id: "ema20", key: "ema", params: { n: 20 }, colors: {}, width: 1.5, hidden: false },
    { id: "ema50", key: "ema", params: { n: 50 }, colors: { v: "#a855f7" }, width: 1.5, hidden: false },
  ],
});
export const DEFAULT_LAYOUT = (instrument: string): LayoutCfg => ({
  grid: "1",
  sync: { symbol: false, tf: false, crosshair: true, range: false, drawings: true },
  charts: [DEFAULT_CHART(instrument)],
  panels: ["lista", "info"],
  watchlistId: null,
});
