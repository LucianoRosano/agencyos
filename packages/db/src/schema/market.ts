import { date, numeric, pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import { tz } from "./_common";

// --- Mercado: datos públicos (no por workspace) para el indicador de acciones y el termómetro ---

/**
 * Cierres diarios de acciones, ETFs e índices (una fila por símbolo y día). `symbol` lleva el mercado adelante:
 * - `ar:GGAL`: acción argentina en pesos (BYMA, vía data912).
 * - `us:AAPL`: acción o ETF de EE. UU. en dólares (vía data912).
 * - `idx:VIX`, `idx:TNX`: índices de referencia (Yahoo Finance, sin garantía).
 */
export const marketBar = pgTable(
  "market_bar",
  {
    symbol: text("symbol").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    close: numeric("close", { precision: 20, scale: 6 }).notNull(),
    volume: numeric("volume", { precision: 22, scale: 2 }),
    fetchedAt: tz("fetched_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.symbol, t.day] })],
);

/** Puntaje del indicador por símbolo y día (para avisar cuando cambia la señal). */
export const marketSignal = pgTable(
  "market_signal",
  {
    symbol: text("symbol").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    score: numeric("score", { precision: 5, scale: 1 }),
    level: text("level").notNull(),
    fetchedAt: tz("fetched_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.symbol, t.day] })],
);
