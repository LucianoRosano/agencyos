/**
 * Alertas (puras). Cada tipo evalúa una condición sobre la **última vela cerrada** y devuelve si está activa.
 * El aviso se dispara cuando la condición pasa de falsa a verdadera (no mientras sigue verdadera) y respeta una espera
 * mínima entre avisos: así no hay repeticiones. No son señales de compra o venta.
 */
import type { Candle } from "./candles";
import { atr, donchian, ema, macd, rsi, sma } from "./indicators";
import { regimeSeries, TREND_LABEL } from "./regime";
import { ANOMALY_LABEL, detectAnomalies, percentileOfLast } from "./stats";

export type AlertKind =
  | "precio_arriba"
  | "precio_abajo"
  | "cruce_medias"
  | "rsi_arriba"
  | "rsi_abajo"
  | "macd_cruce"
  | "ruptura_maximo"
  | "ruptura_minimo"
  | "volatilidad_alta"
  | "volumen_alto"
  | "cambio_regimen"
  | "anomalia";

export const ALERT_KINDS: AlertKind[] = [
  "precio_arriba",
  "precio_abajo",
  "cruce_medias",
  "rsi_arriba",
  "rsi_abajo",
  "macd_cruce",
  "ruptura_maximo",
  "ruptura_minimo",
  "volatilidad_alta",
  "volumen_alto",
  "cambio_regimen",
  "anomalia",
];

export const ALERT_LABEL: Record<AlertKind, string> = {
  precio_arriba: "El precio cierra por encima de un nivel",
  precio_abajo: "El precio cierra por debajo de un nivel",
  cruce_medias: "Cruce de medias móviles (EMA)",
  rsi_arriba: "RSI por encima de un nivel",
  rsi_abajo: "RSI por debajo de un nivel",
  macd_cruce: "MACD cruza su señal",
  ruptura_maximo: "Ruptura del máximo de N velas (resistencia)",
  ruptura_minimo: "Ruptura del mínimo de N velas (soporte)",
  volatilidad_alta: "Volatilidad (ATR) en percentil alto",
  volumen_alto: "Volumen mayor a N veces el promedio",
  cambio_regimen: "Cambio de régimen de tendencia",
  anomalia: "Movimiento estadísticamente inusual",
};

export type AlertParams = {
  level?: number;
  fast?: number;
  slow?: number;
  dir?: "arriba" | "abajo";
  n?: number;
  pct?: number;
  mult?: number;
};

/** Parámetros que pide cada tipo (para el formulario) con su valor por defecto. */
export const ALERT_PARAMS: Record<AlertKind, { key: keyof AlertParams; label: string; def: number | string }[]> = {
  precio_arriba: [{ key: "level", label: "Nivel", def: 0 }],
  precio_abajo: [{ key: "level", label: "Nivel", def: 0 }],
  cruce_medias: [
    { key: "fast", label: "EMA rápida", def: 20 },
    { key: "slow", label: "EMA lenta", def: 50 },
    { key: "dir", label: "Dirección", def: "arriba" },
  ],
  rsi_arriba: [
    { key: "n", label: "Períodos", def: 14 },
    { key: "level", label: "Nivel", def: 70 },
  ],
  rsi_abajo: [
    { key: "n", label: "Períodos", def: 14 },
    { key: "level", label: "Nivel", def: 30 },
  ],
  macd_cruce: [{ key: "dir", label: "Dirección", def: "arriba" }],
  ruptura_maximo: [{ key: "n", label: "Velas", def: 20 }],
  ruptura_minimo: [{ key: "n", label: "Velas", def: 20 }],
  volatilidad_alta: [
    { key: "n", label: "ATR períodos", def: 14 },
    { key: "pct", label: "Percentil mínimo", def: 90 },
  ],
  volumen_alto: [
    { key: "n", label: "Promedio de velas", def: 20 },
    { key: "mult", label: "Veces el promedio", def: 3 },
  ],
  cambio_regimen: [],
  anomalia: [],
};

export type AlertEval = { state: boolean; value: number | null; message: string; needs?: string };

const last = <T>(a: T[], k = 1) => a[a.length - k];

export function evaluateAlert(kind: AlertKind, p: AlertParams, c: Candle[], fmt: (n: number) => string = (n) => n.toPrecision(6)): AlertEval {
  if (c.length < 3) return { state: false, value: null, message: "Faltan velas para evaluar.", needs: "datos" };
  const close = c.map((k) => k.c);
  const k = last(c) as Candle;
  switch (kind) {
    case "precio_arriba":
    case "precio_abajo": {
      const lvl = Number(p.level);
      if (!Number.isFinite(lvl) || lvl <= 0) return { state: false, value: null, message: "Falta el nivel.", needs: "nivel" };
      const st = kind === "precio_arriba" ? k.c > lvl : k.c < lvl;
      return { state: st, value: k.c, message: `Cierre ${fmt(k.c)} ${kind === "precio_arriba" ? "por encima" : "por debajo"} de ${fmt(lvl)}.` };
    }
    case "cruce_medias": {
      const f = ema(close, p.fast ?? 20);
      const s = ema(close, p.slow ?? 50);
      const a = last(f);
      const b = last(s);
      if (a == null || b == null) return { state: false, value: null, message: "Faltan velas para las medias.", needs: "datos" };
      const up = (p.dir ?? "arriba") === "arriba";
      return { state: up ? a > b : a < b, value: a - b, message: `EMA ${p.fast ?? 20} ${up ? "por encima" : "por debajo"} de EMA ${p.slow ?? 50}.` };
    }
    case "rsi_arriba":
    case "rsi_abajo": {
      const r = last(rsi(close, p.n ?? 14));
      const lvl = p.level ?? (kind === "rsi_arriba" ? 70 : 30);
      if (r == null) return { state: false, value: null, message: "Faltan velas para el RSI.", needs: "datos" };
      return { state: kind === "rsi_arriba" ? r > lvl : r < lvl, value: r, message: `RSI ${r.toFixed(1)} ${kind === "rsi_arriba" ? ">" : "<"} ${lvl}.` };
    }
    case "macd_cruce": {
      const m = macd(close);
      const a = last(m.macd);
      const b = last(m.signal);
      if (a == null || b == null) return { state: false, value: null, message: "Faltan velas para el MACD.", needs: "datos" };
      const up = (p.dir ?? "arriba") === "arriba";
      return { state: up ? a > b : a < b, value: a - b, message: `MACD ${up ? "por encima" : "por debajo"} de su señal.` };
    }
    case "ruptura_maximo":
    case "ruptura_minimo": {
      const n = p.n ?? 20;
      // Canal de las n velas ANTERIORES (sin la actual): una ruptura es cerrar fuera de él.
      const d = donchian(c.slice(0, -1), n);
      const up = last(d.upper);
      const lo = last(d.lower);
      if (up == null || lo == null) return { state: false, value: null, message: "Faltan velas.", needs: "datos" };
      return kind === "ruptura_maximo"
        ? { state: k.c > up, value: k.c, message: `Cierre ${fmt(k.c)} sobre el máximo de ${n} velas (${fmt(up)}).` }
        : { state: k.c < lo, value: k.c, message: `Cierre ${fmt(k.c)} bajo el mínimo de ${n} velas (${fmt(lo)}).` };
    }
    case "volatilidad_alta": {
      const a = atr(c, p.n ?? 14);
      const pc = percentileOfLast(a, 252);
      if (pc == null) return { state: false, value: null, message: "Faltan velas para comparar la volatilidad.", needs: "datos" };
      const min = p.pct ?? 90;
      return { state: pc >= min, value: pc, message: `ATR en el percentil ${pc.toFixed(0)} de las últimas velas (umbral ${min}).` };
    }
    case "volumen_alto": {
      if (k.v == null) return { state: false, value: null, message: "Este activo no trae volumen.", needs: "volumen" };
      const prev = c.slice(0, -1).map((x) => x.v);
      const avg = last(sma(prev, p.n ?? 20));
      if (avg == null || avg <= 0) return { state: false, value: null, message: "Faltan velas.", needs: "datos" };
      const ratio = k.v / avg;
      return { state: ratio >= (p.mult ?? 3), value: ratio, message: `Volumen ${ratio.toFixed(1)} veces el promedio de ${p.n ?? 20} velas.` };
    }
    case "cambio_regimen": {
      const reg = regimeSeries(c);
      const a = last(reg);
      const b = last(reg, 2);
      if (!a || !b || a.trend === "sin_datos") return { state: false, value: null, message: "Faltan velas para el régimen.", needs: "datos" };
      // Verdadera solo en la vela del cambio: el aviso sale una vez por cambio.
      return {
        state: a.trend !== b.trend,
        value: a.agree,
        message: `Régimen: ${TREND_LABEL[b.trend]} → ${TREND_LABEL[a.trend]} (${a.agree} de ${a.total} señales).`,
      };
    }
    case "anomalia": {
      const an = detectAnomalies(c).filter((x) => x.t === k.t);
      if (!an.length) return { state: false, value: null, message: "Sin movimientos inusuales en la última vela." };
      const top = an.sort((x, y) => y.score - x.score)[0] as (typeof an)[number];
      return { state: true, value: top.score, message: `${ANOMALY_LABEL[top.kind]}: ${top.reference}.` };
    }
  }
}

/** ¿Corresponde avisar? Solo en la transición a verdadera y pasada la espera mínima. */
export function shouldFire(prev: boolean | null, now: AlertEval, lastFiredAt: number | null, cooldownMin: number, at: number): boolean {
  if (!now.state) return false;
  if (prev === true) return false;
  if (lastFiredAt != null && at - lastFiredAt < cooldownMin * 60_000) return false;
  return true;
}
