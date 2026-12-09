"use client";

import type { TfKey } from "@agencyos/core/trading/candles";
import { useEffect, useRef, useState } from "react";
import type { ChartCandle } from "./price-chart";

export type CandlesMeta = {
  key: string;
  label: string;
  provider: string;
  kind: string;
  priceType: string;
  delay: string;
  quote: string;
  decimals: number;
  hasVolume: boolean;
  hasBuyVolume: boolean;
  hasRange: boolean;
  tfs: TfKey[];
  license: string;
  group: string;
  contract?: string | null;
};
export type CandlesPayload = {
  meta: CandlesMeta;
  tf: TfKey;
  sourceTf: TfKey;
  candles: ChartCandle[];
  formingFrom: number | null;
  fetchedAt: string | null;
  lastTs: number | null;
  error: string | null;
  stale: boolean;
  quality: { counts?: Record<string, number>; bars?: number; checkedAt?: string } | null;
};

/**
 * Velas de un activo desde /api/trading/velas. Los activos de Binance se vuelven a pedir cada 20 s mientras la
 * pestaña está visible (es consulta periódica, no streaming); el resto son diarios y no se repiten.
 */
export function useCandles(key: string | null, tf: TfKey, limit = 1500) {
  const [data, setData] = useState<CandlesPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const reqRef = useRef(0);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    const id = ++reqRef.current;
    const load = async (first: boolean) => {
      if (first) setLoading(true);
      try {
        const r = await fetch(`/api/trading/velas?k=${encodeURIComponent(key)}&tf=${tf}&limit=${limit}`, { cache: "no-store" });
        const j = await r.json();
        if (!alive || id !== reqRef.current) return;
        if (!r.ok) {
          setError(j.error ?? "No se pudieron leer los datos.");
          if (first) setData(null);
        } else {
          setError(null);
          setData(j as CandlesPayload);
        }
      } catch {
        if (alive && first) setError("Sin conexión con el servidor.");
      } finally {
        if (alive && first) setLoading(false);
      }
    };
    void load(true);
    const live = key.startsWith("binance:");
    const timer = live
      ? setInterval(() => {
          if (document.visibilityState === "visible") void load(false);
        }, 20_000)
      : null;
    return () => {
      alive = false;
      if (timer) clearInterval(timer);
    };
  }, [key, tf, limit]);
  return { data, error, loading };
}
