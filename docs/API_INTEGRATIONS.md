# Integraciones de API (Trading y mejora continua)

## Herramientas MCP (para Claude, solo lectura)
| Herramienta | Permiso | Devuelve |
|---|---|---|
| `ver_trading` | `read:trading` | Centro de mando: mercados, listas, posiciones simuladas, riesgo, régimen, alertas, estrategias, macro |
| `ver_trading_activo` | `read:trading` | Contexto de un activo: precio (proveedor y hora), régimen con evidencias, anomalías, pruebas, alertas |
| `ver_evolucion` | `read:agency` | Salud de componentes, mejoras abiertas, decisiones pendientes, agentes y puntaje, dependencias, último informe semanal |

Ninguna herramienta MCP crea órdenes, cambia límites de riesgo, aprueba mejoras ni cambia permisos. Las aprobaciones exigen una persona (`actor.type = "user"`).

## Fuentes de datos
Ver `DATA_SOURCES.md` (conectadas, pendientes, costos y licencias).

## Brokers: investigación (nada conectado)
| Plataforma | API oficial | Lo que permitiría | Requisitos y costos | Estado |
|---|---|---|---|---|
| Interactive Brokers | Client Portal Web API (REST + WebSocket, gateway local) y TWS API | Cuentas, posiciones, órdenes, historial; futuros CME con suscripción de datos | Cuenta IBKR; datos de mercado de bolsa pagos por suscripción; el gateway debe correr y autenticarse | Investigado, no conectado |
| Tradovate | REST + WebSocket | Futuros CME: cuentas, órdenes, posiciones | Acceso a API con costo mensual y suscripción de datos CME | Investigado, no conectado |
| NinjaTrader | NinjaScript (C#, dentro de la plataforma de escritorio); API de brokerage vía Tradovate | Automatización dentro de su plataforma | Windows y licencia de la plataforma | No apto como integración web directa |
| MetaTrader 5 | Paquete Python `MetaTrader5` (solo Windows, terminal abierta) | Forex/CFD del broker que lo ofrezca | Terminal MT5 corriendo; precios propios de cada broker | Investigado, no conectado |

### Requisitos antes de habilitar cualquier conexión real (no implementado)
- **Solo lectura primero:** cuentas, posiciones e historial.
- Claves en el entorno del servidor, nunca en el navegador ni en el repositorio. Referencia en Bitwarden.
- **Modo real apagado por defecto.** Se prende solo con una acción humana con 2FA, nunca por la IA ni por un token MCP.
- **Confirmación de cada orden:** instrumento, contrato y vencimiento, tamaño, riesgo en dinero, más las reglas de riesgo.
- `clientOrderId` contra duplicados, verificación de estado y reconciliación.
- **Freno de emergencia** que cancela todo y bloquea nuevas órdenes.
- Registro completo y auditoría.

Ver `RISK_CONTROLS.md`.

## Registro de npm (mejora continua)
`modules/evolution/deps.ts` consulta `registry.npmjs.org`: la última versión y los avisos de seguridad (el mismo origen que `npm audit`). Es público y sin clave, y no actualiza nada.
