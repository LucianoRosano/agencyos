# Motor de Trading

Estado: 09/12/2026. Código: `packages/core/src/trading/*` (puro, sin base ni red, seguro para el cliente) y `packages/modules/src/trading/*` (servicios).
Todo lo operado es **simulado**. No existe operación real; ver `RISK_CONTROLS.md`.

## 1. Velas y temporalidades (`candles.ts`)
- Vela = `{t, o, h, l, c, v?, bv?}` en UTC (milisegundos). `bv` = volumen comprador agresor (solo Binance).
- Temporalidades: 1s, 5s, 15s, 30s, 1m, 3m, 5m, 15m, 30m, 45m, 1h, 2h, 4h, 1D, 1W, 1M.
- **Solo se ofrece una temporalidad si se puede armar desde la resolución real** de la serie (por ejemplo, 4 h desde 1 h; nunca 1 m desde 1 h). En la pantalla, las demás aparecen deshabilitadas.
- La agregación respeta los cortes del calendario: día UTC, semana que empieza el lunes y mes calendario.
- Calidad (`qualityIssues`): huecos, duplicadas, desordenadas, inconsistentes (`h < max(o,c)`, etc.) y atípicas (rango mayor a k veces la mediana). Ver `DATA_QUALITY.md`.

## 2. Indicadores (`indicators.ts`)
Una sola biblioteca para el gráfico, el escáner, el régimen, el backtest, las alertas y los agentes.
- **Tendencia:** SMA, EMA, WMA, VWMA, HMA, Ichimoku, Supertrend, Parabolic SAR, ADX/DMI.
- **Momentum:** RSI (Wilder), MACD, Estocástico, Stoch RSI, CCI, Williams %R, ROC, Momentum.
- **Volatilidad:** Bollinger, ATR, Keltner, Donchian, volatilidad histórica anualizada.
- **Volumen:** Volumen, OBV, oscilador de volumen, MFI, VWAP (anclado al día, la semana o el mes), VWAP anclado a una fecha y CVD. El CVD solo existe si la serie trae volumen comprador real (`bv`). Es **por vela, no por tick**.
- **Otros:** puntos pivote, Z-score, correlación móvil, beta móvil y fuerza relativa.
- Cada indicador declara qué datos necesita (OHLC, volumen, volumen comprador) y su calentamiento (`warmup`). Si la serie no tiene esos datos, el indicador **no se ofrece**.
- Pruebas: `tests/unit/trading-core.test.ts`, con valores de referencia calculados a mano y casos borde.

## 3. Instrumentos (`instruments.ts`, `catalog.ts`)
- **Forex:** 8 monedas y pares mayores y cruces. Cada par tiene pip, lote de 100.000 y la moneda en que cotiza.
- **Futuros:** ES, MES, NQ, MNQ, YM, MYM, RTY, M2K, CL, MCL, NG, GC, MGC, SI, ZC, ZS, ZW, ZT, ZF, ZN y ZB. Cada uno tiene bolsa, tamaño, tick, valor del tick y del punto, meses, horario y regla de vencimiento.
- **Vencimientos** según la regla de cada contrato, con feriados federales de EE. UU. Se muestran como «verificá en la bolsa».
- **Márgenes:** «no disponible». No hay una fuente gratuita y confiable.
- **Series continuas** (`buildContinuous`), siempre identificadas:
  - sin ajustar;
  - ajustada hacia atrás por diferencia;
  - ajustada por proporción.
- **Cambio de contrato** (`liquidityRollTime`): cuando el siguiente vencimiento supera en volumen al actual.

## 4. Tamaño de posición (`sizing.ts`)
- **Forex:** lotes según el pip y su valor convertido a la moneda de la cuenta.
- **Futuros:** contratos según el tick y su valor (el multiplicador del contrato), con comisión y deslizamiento.
- **Cripto:** unidades con el paso mínimo.
- Devuelve: riesgo en dinero, distancia al stop, tamaño, valor del tick, pérdida y ganancia potencial, y relación R.
- Probado con ejemplos conocidos en `tests/unit/trading-core.test.ts`. Ejemplos: 1 contrato ES con 10 puntos de stop arriesga USD 500; 1 lote EUR/USD con 20 pips arriesga USD 200.

## 5. Estrategias (`backtest.ts`, `templates.ts`)
- **Una estrategia es un dato**, no código:
  - condiciones de entrada largas y cortas (Y/O, cruces, comparaciones contra indicadores o niveles);
  - filtros de horario, sesión, tendencia y volatilidad;
  - stop (ATR, porcentaje o puntos), objetivo en R, trailing y máximo de velas;
  - tamaño por porcentaje de riesgo.
- Se versiona en `trading_strategy_version`. **Una versión nunca se modifica**: editar crea una nueva.
- Plantillas: cruce de EMA, Supertrend, ruptura de Donchian, reversión por RSI, por Bollinger y por Z-score, momentum MACD, EMA+RSI+volumen, ruptura de Londres, rango de apertura de Nueva York y reversión a VWAP. **Una plantilla no garantiza resultados**: hay que probarla.
- **Python:** no se ejecuta código en el servidor (regla de seguridad). Ver «Laboratorio cuantitativo» en `ROADMAP.md`.

## 6. Backtest (`runBacktest`)
- **Sin mirar el futuro:**
  - la señal se evalúa al cierre de la vela *i* y la orden entra a la **apertura de la vela *i+1***;
  - los indicadores en *i* usan solo datos hasta *i*.
- **Stop y objetivo dentro de la misma vela:** se asume primero el stop (supuesto pesimista). Se cuentan como «velas ambiguas».
- **Costos siempre aplicados:** spread, comisión por lado (fija por contrato o lote, o porcentual en cripto) y deslizamiento por lado. **No se puede probar sin costos.**
- **Supuestos:** cada informe lista los exactos (`assumptionsText`).
- **Métricas:**
  - resultados: neto, bruto ganado y perdido, rendimiento, CAGR;
  - tasa de acierto, factor de beneficio, ganancia y pérdida promedio, payoff, esperanza (en dinero y en R);
  - caída: máxima, promedio y duración;
  - recuperación, Sharpe, Sortino, Calmar y volatilidad;
  - velas promedio en operación, rachas, exposición y comisiones.
- **Advertencias** cuando la muestra es chica (por ejemplo, menos de 30 operaciones).
- **Cortes** por hora de entrada (en hora argentina), dirección, año, mes, motivo de salida, sesión y día de la semana, más la distribución de R.

## 7. Validación (`validation.ts`)
- **Fuera de muestra:** 70/30 por defecto. Se optimiza sobre la parte de adentro y se evalúa la de afuera **una sola vez**.
- **Walk-forward:** ventanas que avanzan; en cada una se optimiza adentro y se prueba afuera.
- **Monte Carlo:** reordenamiento de operaciones y variación de costos, con semilla fija. Da la distribución de caídas y el riesgo de terminar perdiendo.
- **Sensibilidad:** cada parámetro se prueba al 60, 80, 100, 120 y 140 % de su valor (hasta 40 corridas). Se marca como frágil si el resultado se da vuelta con cambios chicos.
- **Por régimen:** resultado de las operaciones según el régimen en que entraron (ver `MARKET_REGIME_DETECTOR.md`).
- La estrategia solo puede quedar **«validada» si una persona lo marca** y existe una prueba fuera de muestra de esa versión.

## 8. Arena (`runArena`, `leaderboard`)
Ver `STRATEGY_COMPETITION.md`.

## 9. Simulación
- **Papel** (`paper.ts`, `modules/trading/sim.ts`):
  - órdenes de mercado, límite y stop, con stop y objetivo;
  - se ejecutan contra velas reales a medida que llegan (trabajo `trading-paper` cada 5 minutos, o al abrir la pantalla);
  - aplican spread, comisión y deslizamiento;
  - `clientOrderId` evita duplicados;
  - cada orden pasa primero por las reglas de riesgo.
- **Repaso del pasado:** ver `TRADING_SIMULATOR_ACADEMY.md`.
- **Separación de cuentas:** las cuentas son `paper` o `replay`, y nunca se mezclan saldos. **No existe el tipo «real».**

## 10. Alertas (`alerts.ts`)
- Tipos: precio arriba o abajo, cruce de medias, RSI arriba o abajo, cruce de MACD, ruptura de máximo o mínimo, volatilidad alta, volumen alto, cambio de régimen y movimiento inusual.
- Se evalúan sobre **velas cerradas**.
- Saltan **en el borde**: cuando la condición pasa de falsa a verdadera, con un tiempo de espera. Así no se repiten.
- Las revisa el trabajo `trading-alerts` cada 5 minutos (cuando hay worker) y avisan por las notificaciones de la app.

## 11. Trabajos del worker (`apps/worker/src/registry.ts`)
| Trabajo | Cuándo (UTC) | Qué hace |
|---|---|---|
| `trading-alerts` | cada 5 min | Evalúa alertas activas |
| `trading-paper` | cada 5 min | Ejecuta órdenes y stops en papel |
| `trading-daily` | 13:20 y 22:20 | BCE, series de FRED y macro |
| `trading-cot` | sábados 09:15 | Informe COT de la CFTC |
| `trading-news` | cada hora | RSS oficiales (Fed, BCE) |
| `trading-quality` | 05:35 | Control de calidad de todas las series |

**Sin el worker desplegado, nada de esto corre solo.** Los datos se bajan al abrir cada pantalla.
