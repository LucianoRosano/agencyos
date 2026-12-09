# 23 · Trading & Market Intelligence + Mejora continua: auditoría, diagnóstico y plan

**Fecha:** 09/12/2026 · Pedidos: «MASTER DEVELOPMENT PROMPT — TRADING & MARKET INTELLIGENCE 1.0», «ADVANCED TRADING INTELLIGENCE SUITE» (mapa de calor, arena, academia, régimen, centro de mando) y «CONTINUOUS INTELLIGENCE & SELF-IMPROVEMENT ENGINE».
Reglas de esta vuelta: **extender lo que ya existe**, nada de datos inventados, nada de botones sin función, y **ninguna operación real**. Lo que depende de una cuenta, una licencia o un pago queda marcado como pendiente con la forma de habilitarlo.

## 1. Auditoría (verificada en el código y en la red el 09/12/2026)

### 1.1 Lo que ya existe y se reutiliza
| Pedido | Ya existe | Dónde | Qué hacemos |
|---|---|---|---|
| Finance & Quant / Strategy Quant | Laboratorio de estrategias **diarias, solo compras, sobre cierres**: reglas como datos, backtest con costos, generador genético, 7 pruebas de robustez (fuera de muestra, walk-forward, vecinos, Monte Carlo, azar, costos, otros activos), Pine/Python | `core/strategy.ts`, `core/strategy-lab.ts`, `modules/strategy`, `/inversiones/estrategias` | Se conserva para inversiones de largo plazo. Trading suma un motor nuevo **intradía, OHLC, largo y corto, con contratos reales** (no se podía extender el diario sin romperlo: trabaja con cierres y todo el capital). Se reutilizan el RNG con semilla y los criterios de veredicto. |
| Datos de mercado | Cierres diarios de acciones AR/EE. UU., ETFs, VIX, tasa 10 años, BTC/ETH (data912, Yahoo, CoinGecko) | `modules/market`, tabla `market_bar` | Siguen alimentando Inversiones. Trading guarda **velas OHLC con proveedor, tipo de precio y resolución** en tablas propias (`trading_series`, `trading_bar`). |
| Diario de operaciones, tamaño de posición, «calor» de la cartera | Diario de compras/ventas de inversiones con emoción y errores; `positionSize` para acciones | `core/journal.ts`, `/inversiones/diario` | El diario de trading es otro (intradía, R múltiplos, contratos). Se reutilizan las listas de emociones y errores y el estilo de los hallazgos. |
| Divisas | Dólar argentino (MEP, CCL, blue), monedas del mundo diarias, alertas | `modules/fx`, `/divisas` | Forex de trading usa pares, sesiones y fortaleza; los datos del BCE se guardan aparte con su etiqueta. |
| Central Intelligence | Departamentos, agentes con motores y con IA, memoria, misiones, oportunidades, informes, **observabilidad** (trabajos, agentes, costos), integraciones, riesgos, simulador, predicciones | `modules/agency`, `/central/*` | Trading entra como departamento con agentes de motor (sin costo). La mejora continua se suma a la Central y reutiliza observabilidad, integraciones, informes y oportunidades. |
| Global & Market Intelligence / Research Factory / Decision Intelligence | Fuentes de inteligencia (RSS), investigaciones, ¿Conviene?, decisiones | `modules/intel`, `modules/research`, `modules/decide` | Las noticias de bancos centrales se cargan como fuentes de Inteligencia (oficiales y con RSS). |
| MCP y agentes | Servidor MCP con alcances, aprobaciones, auditoría | `modules/mcp` | Herramientas de solo lectura con alcance nuevo `read:trading`, fuera de `read:all`. |
| Worker | pg-boss con trabajos diarios y por minuto | `apps/worker` | Trabajos nuevos registrados, **sin servidor desplegado todavía**: no corren 24/7 hasta que esté el VPS. |

### 1.2 Lo que no existe
Gráficos de velas interactivos, timeframes intradía, indicadores sobre OHLC, herramientas de dibujo, watchlists, layouts, especificaciones de futuros, vencimientos y rollover, sesiones Forex, fortaleza de monedas, correlaciones entre pares, estructura de mercado, patrones de velas, régimen de mercado, backtesting intradía con contratos, arena de estrategias, replay sin datos futuros, paper trading, diario de trading, reglas de riesgo con bloqueo, COT, mapa de calor, centro de mando. Mejora continua: estado de salud consolidado, propuestas de mejora con ciclo de vida, radar tecnológico, informe de dependencias, puntaje de agentes, informe semanal de evolución.

### 1.3 Duplicaciones que se evitan
- **Un solo motor de indicadores** (`core/trading/indicators.ts`) para gráfico, escáner, régimen, backtest, alertas y agentes.
- **Un solo catálogo de instrumentos** (`core/trading/instruments.ts`) para gráfico, calculadora, backtest y paper.
- **Una sola tabla de velas** con proveedor y tipo de precio; el gráfico, el replay y el backtest leen lo mismo.
- **Observabilidad** ya existe: la salud del sistema la consume, no la copia.
- **Notificaciones** existentes para alertas (respetan horario de descanso y no repiten).

### 1.4 Fuentes de datos: lo que respondió desde este entorno (09/12/2026)
| Fuente | Qué da | Costo / clave | Estado |
|---|---|---|---|
| **Binance** (`data-api.binance.vision`, solo datos de mercado) | Velas spot de cripto desde **1 segundo**, volumen y **volumen comprador agresor** real por vela | Gratis, sin clave | ✅ respondió (velas 1s y 1m) |
| **BCE** vía Frankfurter (`api.frankfurter.dev`) | Tipo de cambio **de referencia** diario (USD, JPY, GBP, CHF, AUD, CAD, NZD contra EUR). No es un precio operable, no tiene OHLC ni bid/ask | Gratis, sin clave | ✅ respondió |
| **FRED** (`fred.stlouisfed.org/graph/fredgraph.csv`) | Series diarias y mensuales: tasas, índice del dólar amplio, VIX, S&P 500, Nasdaq, WTI, CPI, empleo | Gratis sin clave (CSV público); la API oficial pide clave gratuita | ✅ respondió |
| **CFTC** Public Reporting (Socrata) | COT semanal: Legacy (comerciales, no comerciales, no reportables) y TFF | Gratis, dominio público | ✅ respondió (`6dca-aqww`, `gpe5-46if`) |
| Fed (RSS oficial) | Comunicados | Gratis | ✅ respondió |
| Yahoo Finance | — | No oficial | ❌ 429; no se usa para trading |
| OANDA v20 (práctica) | Forex con bid/ask desde 5 s | Cuenta de práctica gratuita + token | ⏳ 401 sin token |
| Futuros CME en tiempo real o intradía | — | Licencia de la bolsa (vía broker o Databento, con costo) | ⏳ no hay fuente gratuita y licenciada |
| Calendario con consenso y previsiones | — | Proveedores pagos | ⏳ no se inventa: sin proveedor se muestran solo fechas oficiales y el dato publicado |

Detalle de cada proveedor, licencias y cómo habilitar los pendientes: `docs/DATA_SOURCES.md`.

### 1.5 Limitaciones que se dicen en pantalla
1. **Forex intradía y futuros intradía no tienen fuente gratuita licenciada.** Se resuelve con **importación de CSV** (por ejemplo exportado de tu plataforma o broker), con el proveedor declarado por vos, o con OANDA cuando cargues el token. El gráfico de un par con datos del BCE es **diario y de línea** (un valor por día): no se dibujan velas falsas.
2. **Order flow** (footprint, DOM, Time & Sales, profundidad) necesita datos tick a tick o de libro: **no se simula con velas**. Con Binance hay volumen comprador agresor real por vela, que permite delta y CVD por vela (se indica que es por vela, no por tick).
3. **Márgenes de futuros**: no hay fuente confiable gratuita; se muestran como «no disponible». Tamaño, tick y multiplicador son datos fijos de la especificación del contrato; los vencimientos se calculan por la regla del contrato con feriados federales de EE. UU. y se marcan «verificá en la bolsa».
4. **LIVE TRADING no existe** y no se construye en esta vuelta: no hay broker conectado. Los modos son Análisis y Paper (simulado). Ningún agente puede cambiar de modo, límites de riesgo ni credenciales.
5. El servidor no está desplegado: los trabajos (bajar velas, COT, revisar alertas) existen en el worker pero **no corren solos hasta el VPS**. Mientras tanto, los datos se bajan **cuando abrís la pantalla**.

## 2. Arquitectura

```
core/trading/*        (puro, seguro para el cliente, probado)
  candles · timeframes · indicators · instruments (FX + futuros, vencimientos, continuas) · sessions (con horario de verano)
  sizing (lotes y contratos) · stats (correlación, fortaleza, volatilidad) · structure (swings, BOS/CHoCH, FVG, patrones)
  regime · backtest (motor + métricas) · validation (fuera de muestra, walk-forward, Monte Carlo, sensibilidad) · risk · journal
db/schema/trading.ts  trading_series, trading_bar, trading_cot, watchlists, layouts, dibujos, plantillas, estrategias + versiones,
                      backtests, competencias, cuentas paper, órdenes, operaciones (diario), reglas de riesgo, alertas, replays, ajustes
modules/trading/*     providers (binance, ecb, fred, cftc, csv) · data (asegurar series, calidad) · service · queries · jobs · mcp
apps/web /trading     Panel · Terminal · Mapa · Forex · Futuros · Macro/COT · Estrategias · Arena · Replay · Paper · Diario · Riesgo · Datos
```

- **Permisos:** recurso nuevo `trading`, solo el dueño (como inversiones). Alcance MCP `read:trading`, fuera de `read:all`. No existe un alcance de escritura para agentes.
- **Gráficos:** TradingView **Lightweight Charts** (Apache 2.0, con el logo de atribución que pide la licencia), cargado solo en las pantallas con gráfico. No es la plataforma de TradingView: los dibujos, plantillas, layouts y sincronización son nuestros. Se evaluaron Advanced Charts (licencia previa por solicitud, no para uso propio sin acuerdo), ECharts (bueno para mapas de calor, pesado para velas en vivo) y Highcharts Stock (licencia comercial paga).
- **Indicadores en el navegador** con las mismas funciones que usa el servidor: cambiar un parámetro no viaja al servidor.
- **Velas en vivo:** el gráfico pide velas nuevas cada pocos segundos **mientras está abierto** (Binance). No hay WebSocket propio ni proceso 24/7.
- **Replay:** el servidor solo entrega velas hasta el cursor; los indicadores se calculan sobre lo visible, así que no pueden mirar el futuro.

## 3. Mejora continua (Continuous Intelligence)

Se suma a la Central (`/central/evolucion`), sin copiar observabilidad:
- **Salud del sistema** con estados claros (Operativo, Degradado, Sin conexión, Error, Configuración requerida, Mantenimiento) calculados de chequeos reales: base de datos, worker (último trabajo), integraciones (configuradas o no), proveedores de datos (última respuesta), trabajos fallidos, agentes y gasto de IA.
- **Propuestas de mejora** con los 12 campos pedidos y ciclo de vida (Descubierta → … → Desplegada / Rechazada / Diferida), con memoria de lo rechazado para no repetir.
- **Radar tecnológico** (ADOPT/TRIAL/ASSESS/HOLD/REJECT) y **dependencias** con versión instalada contra la última del registro de npm (consulta real).
- **Rendimiento de agentes** con métricas observables de las ejecuciones guardadas.
- **Informe semanal** que separa lo hecho de lo recomendado.
- **Gobernanza**: nivel 1 (análisis) automático; nivel 2 (código) solo en ramas, con pruebas; nivel 3 (producción, permisos, costos, trading real, envíos) siempre con tu aprobación. El sistema no puede subir su propio nivel.

## 4. Plan por fases (orden de ejecución)
1. Auditoría y arquitectura (este documento, `TRADING_ENGINE.md`, `DATA_SOURCES.md`).
2. Núcleo puro con pruebas: velas, timeframes, indicadores, instrumentos, sesiones, tamaño de posición, estadísticas.
3. Datos: esquema, proveedores, importación CSV, calidad.
4. Terminal: gráficos, timeframes reales, indicadores, dibujos, watchlists, layouts.
5. Forex y Futuros: sesiones, fortaleza, correlaciones, especificaciones, vencimientos, rollover.
6. Análisis avanzado y régimen; mapa de calor y anomalías.
7. Motor de backtest, constructor, arena y robustez.
8. Replay, paper trading, diario, reglas de riesgo con bloqueo.
9. Macro y COT; centro de mando; alertas.
10. Agentes, MCP e integración con la Central.
11. Mejora continua.
12. Verificación completa y documentación.
