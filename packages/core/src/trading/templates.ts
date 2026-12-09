/**
 * Estrategias de ejemplo con reglas objetivas (puras). Son **puntos de partida para investigar**: el nombre no dice
 * que ganen. Cada una se prueba con tus datos y tus costos antes de creerle.
 */
import type { Cond, Operand, StrategySpec } from "./backtest";

const close: Operand = { k: "price", f: "c" };
const ind = (key: string, out: string, params: Record<string, number> = {}): Operand => ({ k: "ind", ind: key, out, params });
const val = (v: number): Operand => ({ k: "value", v });
const cond = (a: Operand, op: Cond["op"], b: Operand): Cond => ({ a, op, b });

const base: Omit<StrategySpec, "longEntry" | "shortEntry" | "longExit" | "shortExit"> = {
  version: 1,
  stop: { kind: "atr", mult: 2, n: 14 },
  target: { kind: "r", v: 2 },
  trail: null,
  maxBars: null,
  sessions: [],
  weekdays: null,
  trendFilter: null,
  volFilter: null,
  sizing: { kind: "risk", pct: 1 },
};

export type TemplateCategory = "tendencia" | "reversion" | "momentum" | "price_action" | "forex" | "futuros";
export const CATEGORY_LABEL: Record<TemplateCategory, string> = {
  tendencia: "Seguimiento de tendencia",
  reversion: "Reversión a la media",
  momentum: "Momentum",
  price_action: "Price action",
  forex: "Forex",
  futuros: "Futuros",
};

export type Template = { key: string; name: string; category: TemplateCategory; description: string; spec: StrategySpec };

export const TRADING_TEMPLATES: Template[] = [
  {
    key: "ema_cross",
    name: "Cruce de EMA 20/50",
    category: "tendencia",
    description: "Compra cuando la EMA 20 cruza arriba de la EMA 50 y vende en corto al revés. Stop 2 ATR, objetivo 2 R.",
    spec: {
      ...base,
      longEntry: [cond(ind("ema", "v", { n: 20 }), "crossAbove", ind("ema", "v", { n: 50 }))],
      shortEntry: [cond(ind("ema", "v", { n: 20 }), "crossBelow", ind("ema", "v", { n: 50 }))],
      longExit: [],
      shortExit: [],
    },
  },
  {
    key: "supertrend",
    name: "Supertrend",
    category: "tendencia",
    description: "Entra cuando Supertrend (10, 3) cambia de dirección y sale con el cambio contrario. Stop 2 ATR, sin objetivo fijo.",
    spec: {
      ...base,
      target: null,
      longEntry: [cond(ind("supertrend", "dir", { n: 10, mult: 3 }), "crossAbove", val(0))],
      shortEntry: [cond(ind("supertrend", "dir", { n: 10, mult: 3 }), "crossBelow", val(0))],
      longExit: [cond(ind("supertrend", "dir", { n: 10, mult: 3 }), "lt", val(0))],
      shortExit: [cond(ind("supertrend", "dir", { n: 10, mult: 3 }), "gt", val(0))],
    },
  },
  {
    key: "donchian",
    name: "Ruptura de Donchian 20",
    category: "tendencia",
    description: "Compra al cerrar sobre el máximo de 20 velas (el canal de la vela anterior) y sale al perforar el mínimo de 10. Stop 2 ATR, arrastre 3 ATR.",
    spec: {
      ...base,
      target: null,
      trail: { kind: "atr", mult: 3, n: 14 },
      longEntry: [cond(close, "crossAbove", ind("donchian", "upper", { n: 20 }))],
      shortEntry: [],
      longExit: [cond(close, "lt", ind("donchian", "lower", { n: 10 }))],
      shortExit: [],
    },
  },
  {
    key: "rsi_reversion",
    name: "Reversión con RSI 2",
    category: "reversion",
    description: "Compra cuando el RSI 2 baja de 10 con el precio sobre la EMA 200; sale cuando el cierre supera la SMA 5. Stop 2 ATR.",
    spec: {
      ...base,
      target: null,
      trendFilter: { n: 200 },
      longEntry: [cond(ind("rsi", "v", { n: 2 }), "lt", val(10))],
      shortEntry: [],
      longExit: [cond(close, "gt", ind("sma", "v", { n: 5 }))],
      shortExit: [],
    },
  },
  {
    key: "bollinger_reversion",
    name: "Reversión en Bollinger",
    category: "reversion",
    description: "Compra cuando el cierre cruza hacia arriba la banda inferior (20, 2) y sale en la media. Vende en corto al revés.",
    spec: {
      ...base,
      target: null,
      longEntry: [cond(close, "crossAbove", ind("bb", "lower", { n: 20, mult: 2 }))],
      shortEntry: [cond(close, "crossBelow", ind("bb", "upper", { n: 20, mult: 2 }))],
      longExit: [cond(close, "gt", ind("bb", "mid", { n: 20, mult: 2 }))],
      shortExit: [cond(close, "lt", ind("bb", "mid", { n: 20, mult: 2 }))],
    },
  },
  {
    key: "zscore_reversion",
    name: "Reversión por Z-Score",
    category: "reversion",
    description: "Compra con Z-Score 20 menor a −2 y sale cuando vuelve a 0. Vende en corto al revés.",
    spec: {
      ...base,
      target: null,
      longEntry: [cond(ind("zscore", "v", { n: 20 }), "lt", val(-2))],
      shortEntry: [cond(ind("zscore", "v", { n: 20 }), "gt", val(2))],
      longExit: [cond(ind("zscore", "v", { n: 20 }), "gt", val(0))],
      shortExit: [cond(ind("zscore", "v", { n: 20 }), "lt", val(0))],
    },
  },
  {
    key: "macd_momentum",
    name: "Momentum MACD",
    category: "momentum",
    description: "Compra cuando el MACD cruza arriba de su señal con el MACD sobre cero; corto al revés. Stop 1,5 ATR, objetivo 2 R.",
    spec: {
      ...base,
      stop: { kind: "atr", mult: 1.5, n: 14 },
      longEntry: [cond(ind("macd", "macd"), "crossAbove", ind("macd", "signal")), cond(ind("macd", "macd"), "gt", val(0))],
      shortEntry: [cond(ind("macd", "macd"), "crossBelow", ind("macd", "signal")), cond(ind("macd", "macd"), "lt", val(0))],
      longExit: [],
      shortExit: [],
    },
  },
  {
    key: "ema_rsi_volume",
    name: "EMA + RSI + volumen",
    category: "momentum",
    description: "EMA 20 cruza arriba de EMA 50, RSI 14 sobre 55 y volumen sobre su promedio de 20 (oscilador de volumen > 0). Necesita volumen.",
    spec: {
      ...base,
      longEntry: [
        cond(ind("ema", "v", { n: 20 }), "crossAbove", ind("ema", "v", { n: 50 })),
        cond(ind("rsi", "v", { n: 14 }), "gt", val(55)),
        cond(ind("vosc", "v", { short: 5, long: 20 }), "gt", val(0)),
      ],
      shortEntry: [],
      longExit: [],
      shortExit: [],
    },
  },
  {
    key: "london_breakout",
    name: "Ruptura de Londres",
    category: "forex",
    description:
      "Solo entra entre las 8 y las 11 de Londres: compra al romper el máximo de las 12 velas anteriores (Donchian 12) y vende en corto al perforar el mínimo. Pensada para velas de 15 m o 30 m.",
    spec: {
      ...base,
      stop: { kind: "atr", mult: 1.5, n: 14 },
      target: { kind: "r", v: 1.5 },
      maxBars: 24,
      sessions: [{ tz: "Europe/London", from: "08:00", to: "11:00" }],
      weekdays: [1, 2, 3, 4, 5],
      longEntry: [cond(close, "crossAbove", ind("donchian", "upper", { n: 12 }))],
      shortEntry: [cond(close, "crossBelow", ind("donchian", "lower", { n: 12 }))],
      longExit: [],
      shortExit: [],
    },
  },
  {
    key: "ny_open_range",
    name: "Rango de apertura de Nueva York",
    category: "futuros",
    description:
      "Solo entra entre las 10:00 y las 12:00 de Nueva York: compra al romper el máximo de las 6 velas previas (con 5 m, la primera media hora) y vende en corto al perforar el mínimo. Sale a las 24 velas.",
    spec: {
      ...base,
      stop: { kind: "atr", mult: 1, n: 14 },
      target: { kind: "r", v: 2 },
      maxBars: 24,
      sessions: [{ tz: "America/New_York", from: "10:00", to: "12:00" }],
      weekdays: [1, 2, 3, 4, 5],
      longEntry: [cond(close, "crossAbove", ind("donchian", "upper", { n: 6 }))],
      shortEntry: [cond(close, "crossBelow", ind("donchian", "lower", { n: 6 }))],
      longExit: [],
      shortExit: [],
    },
  },
  {
    key: "vwap_reversion",
    name: "Reversión a VWAP",
    category: "futuros",
    description: "Compra cuando el cierre está más de 2 desvíos por debajo de su media y bajo el VWAP diario; sale al tocar el VWAP. Necesita volumen.",
    spec: {
      ...base,
      target: null,
      longEntry: [cond(ind("zscore", "v", { n: 20 }), "lt", val(-2)), cond(close, "lt", ind("vwap", "v", { anchor: 1 }))],
      shortEntry: [cond(ind("zscore", "v", { n: 20 }), "gt", val(2)), cond(close, "gt", ind("vwap", "v", { anchor: 1 }))],
      longExit: [cond(close, "gt", ind("vwap", "v", { anchor: 1 }))],
      shortExit: [cond(close, "lt", ind("vwap", "v", { anchor: 1 }))],
    },
  },
];

export const TEMPLATE_BY_KEY = new Map(TRADING_TEMPLATES.map((t) => [t.key, t]));
