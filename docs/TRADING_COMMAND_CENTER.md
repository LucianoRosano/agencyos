# Centro de mando de Trading (Trading Command Center)

Pantalla: **Trading** (`/trading`). Datos: `commandCenter()` en `modules/trading/queries.ts`. Herramienta MCP: `ver_trading`.

## Módulos
| Módulo | Contenido | Fuente |
|---|---|---|
| Mercados | Cotizaciones de referencia (cripto, Forex de referencia, índices, tasas, materias primas) con proveedor, tipo de precio, demora y hora | Binance, BCE, FRED |
| Sesiones de Forex | Sydney, Tokio, Londres y Nueva York en hora argentina, abiertas o cerradas, y solapamientos (con horario de verano de cada país) | `core/trading/sessions.ts` |
| Mis listas | Listas de seguimiento con precio, variación y alertas | Listas (compartidas con terminal, mapa y alertas) |
| Posiciones simuladas | Papel y repaso, **separados**: entrada, actual, stop, objetivo, tamaño, resultado, riesgo y tiempo | `trading_order`, `trading_trade` |
| Riesgo | Riesgo abierto, caída, pérdida del día, límites y estado del freno | `core/trading/risk.ts` |
| Régimen (diario) | Régimen de los activos seguidos | `core/trading/regime.ts` |
| Alertas | Últimas alertas disparadas | `trading_alert_hit` |
| Estrategias | Estado y última prueba (con costos) | Biblioteca |
| Macro y noticias | Datos oficiales recientes y comunicados de bancos centrales | FRED, RSS |

- Cada dato muestra su fuente y su hora. Si no hay datos, el módulo lo dice.
- El agente «Trading Briefing» de la Central es esta misma pantalla (motor propio, sin IA). Un informe diario redactado con IA queda para cuando haya proveedor configurado.

## Pendiente
- **Diseño configurable** (agregar, quitar y reordenar módulos): hoy el orden es fijo. Los espacios de trabajo configurables existen en el terminal (`trading_layout`).
- **Calendario con consenso y previsión:** necesita proveedor pago (`DATA_SOURCES.md`).
- **Asistente de trading con IA** conversacional: Claude puede consultar todo esto vía MCP (`ver_trading`, `ver_trading_activo`); un asistente interno necesita proveedor de IA.
