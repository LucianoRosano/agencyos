# Calidad de datos (Trading)

## Qué se controla (`qualityIssues`, `core/trading/candles.ts`)
| Problema | Regla |
|---|---|
| Hueco | Falta una o más velas entre dos consecutivas. No cuenta fines de semana de Forex y futuros, ni cierres diarios de futuros |
| Duplicada | Dos velas con la misma hora (en la base se evita con una clave única `series_id + ts`) |
| Desordenada | Hora menor que la anterior |
| Inconsistente | `h < max(o, c)`, `l > min(o, c)`, `h < l` o valores no positivos |
| Atípica | Rango mayor a k veces (k = 20 por defecto) la mediana de los rangos |

## Cuándo corre
- Al importar un CSV: las filas inválidas se rechazan con el número de línea.
- Al bajar velas de un proveedor: se normalizan a UTC y se deduplican.
- Cada día a las 05:35 UTC (trabajo `trading-quality`, cuando el worker esté desplegado). El resultado queda en `trading_series.quality`.
- A pedido, desde Trading → Datos.

## Qué se muestra
En cada gráfico y en Datos:
- proveedor y tipo de precio;
- zona horaria (siempre UTC guardado y hora argentina mostrada);
- demora conocida;
- última vela y última actualización;
- cantidad de problemas por tipo, con ejemplos.

Además:
- Si la última vela está atrasada respecto de lo esperado, la salud del sistema lo marca como **Degradado** (`SYSTEM_HEALTH.md`).
- Una vela que todavía no cerró **no se usa** en alertas, régimen ni backtest.

## Lo que no se hace
- No se rellenan huecos ni se interpolan precios.
- No se mezclan proveedores en una misma serie.
- No se arma una temporalidad menor que la nativa.
