# Arquitectura de Trading & Market Intelligence

Detalle del motor: `TRADING_ENGINE.md`. Fuentes: `DATA_SOURCES.md`. Riesgo: `RISK_CONTROLS.md`. Especificación funcional: `23-trading.md`.

## Capas (las mismas del resto de AGENCYOS)
```
UI (apps/web/app/(app)/trading/*, components/trading/*)
  → Server Actions (trading/actions.ts, run())
    → modules/trading/{service,queries,data,providers,lab,sim,jobs}.ts
      → core/trading/* (cálculo puro: indicadores, régimen, riesgo, backtest, validación, sesiones, academia)
      → db (trading_* tablas)
worker (pg-boss) → modules/trading/jobs.ts (ingesta, calidad, alertas)
MCP → ver_trading, ver_trading_activo (read:trading, solo lectura)
```

## Capa compartida (Shared Intelligence Layer)
**Un solo** cálculo de cada cosa, reutilizado por las cinco herramientas:

| Pieza | Archivo | Lo usan |
|---|---|---|
| Maestro de instrumentos | `trading_series` + `core/trading/instruments.ts` y `catalog.ts` (especificaciones de futuros y Forex) | todas |
| Velas y agregación | `trading_bar`, `core/trading/candles.ts` (solo agrega hacia arriba, nunca inventa) | terminal, mapa, régimen, arena, repaso |
| Indicadores | `core/trading/indicators.ts` (todos sin mirar el futuro) | terminal, estrategias, régimen, alertas, repaso |
| Régimen | `core/trading/regime.ts` | régimen, arena (por régimen), centro de mando, alertas |
| Backtest y validación | `core/trading/backtest.ts`, `validation.ts` | estrategias, arena |
| Riesgo y tamaño | `core/trading/risk.ts`, `sizing.ts` | calculadora, papel, repaso, centro de mando |
| Alertas | `core/trading/alerts.ts` + `evaluateAlerts` (service) | terminal, régimen, listas, centro de mando |
| Listas | `trading_watchlist` + `trading_watch_item` | terminal, mapa, centro de mando, alertas, MCP |
| Diario | `trading_trade` (origen papel/repaso/manual) | diario, academia, conducta, centro de mando |

## Contexto de un activo
Para un mismo activo, cada pantalla lee las mismas tablas (no hay copias que se desincronicen):
- el **terminal** (`/trading/terminal?k=<clave>&tf=<temporalidad>`) muestra precio, proveedor, hora, dibujos e indicadores;
- **Régimen** (`/trading/regimen`) muestra régimen por temporalidad y evidencias;
- el **mapa** muestra rendimiento y anomalías;
- **Estrategias/Arena**, las pruebas sobre ese activo;
- **Alertas** y el **Diario**, lo suyo.

Para Claude, `ver_trading_activo` devuelve:
- proveedor, tipo de precio y demora;
- última vela cerrada;
- régimen con evidencias;
- alineación entre temporalidades;
- qué pasó después de cada régimen.

Pendiente: una ficha única por activo que junte todo en una sola pantalla.

## Modos
- **Análisis** y **simulación** (papel y repaso).
- **Real no existe.** No hay código de envío de órdenes ni de claves de broker. Ver `API_INTEGRATIONS.md` y `RISK_CONTROLS.md`.

## Decisiones
- **Gráficos:** TradingView Lightweight Charts (Apache-2.0, ~45 KB gzip, cargado solo en el terminal). La Charting Library avanzada requiere licencia y acceso aprobado: no se usa. Dibujos, paneles y herramientas son propios.
- **Almacenamiento:** Postgres con índice `(instrument_id, tf, ts)`. TimescaleDB queda como opción si el volumen intradía lo pide (`SCALING.md`).
- **Sin WebSocket por ahora:** los datos conectados son de referencia (diarios o de 1 minuto sin licencia de tiempo real para Forex y futuros). El terminal refresca por consulta. Streaming queda para cuando haya un proveedor con licencia.
- **Código de usuario (Python):** no se ejecuta en el servidor. Necesita un sandbox aislado (`ROADMAP.md`).
