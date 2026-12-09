# Controles de riesgo

## Modos
| Modo | Qué permite | Estado |
|---|---|---|
| **Análisis** | Gráficos, datos, indicadores, estrategias y pruebas | Activo |
| **Papel** (simulación) | Órdenes simuladas contra velas reales, repaso del pasado y academia | Activo |
| **Real** | Operar en un broker | **No existe.** No hay broker conectado ni código que envíe órdenes. Habilitarlo requiere aprobación explícita de Luciano, un plan aprobado y todo lo de la sección «Requisitos para operar en real» |

El modo (Análisis o Papel) y los límites **solo los cambia una persona desde la app**:
- `assertHuman` en `modules/trading/service.ts` rechaza cualquier actor que no sea un usuario (agentes, MCP, procesos);
- el MCP de trading es de **solo lectura** (`read:trading`) y no existe un alcance de escritura.

## Reglas (`core/trading/risk.ts`, por espacio de trabajo)
| Regla | Por defecto |
|---|---|
| Riesgo máximo por operación | 1 % del saldo |
| Pérdida diaria máxima | sin límite (configurable) |
| Pérdida semanal máxima | sin límite (configurable) |
| Caída máxima desde el pico | 20 % |
| Operaciones por día | 10 |
| Posiciones abiertas a la vez | 3 |
| Contratos máximos | sin límite (configurable) |
| Horarios permitidos | todos (configurable por franja) |
| **Freno de emergencia** | apagado |

- Toda orden simulada pasa por `checkOrder` **antes** de registrarse.
- Si una regla se incumple, la orden se **rechaza con el motivo** y queda en el registro.
- **Una orden sin stop se rechaza**: no se puede medir su riesgo.
- El **freno de emergencia** bloquea toda orden nueva, de papel o de repaso.
- Los límites **no se modifican solos**.
- Cada cambio queda en la actividad con el antes y el después (`trading.riesgo_cambiado`).

## Riesgo en futuros y Forex
- El riesgo se calcula con el valor real del punto:
  - futuros: el multiplicador del contrato;
  - Forex: 100.000 unidades por lote, con el pip convertido a la moneda de la cuenta.
- **Nunca se usa un tamaño de contrato genérico.**
- Un CSV de futuros con contrato declarado (por ejemplo, MESZ6) toma el multiplicador de esa especificación.

## Duplicados y registro
- Cada orden lleva un `clientOrderId` único por cuenta. Repetirlo devuelve «duplicada» y no crea otra.
- Las operaciones no se borran. El diario guarda entrada, salida, stop, objetivo, tamaño, riesgo, R, costos, motivo y notas.

## Requisitos para operar en real (cuando Luciano lo apruebe)
1. Broker con API oficial, evaluado en `API_INTEGRATIONS.md`.
2. Credenciales solo en el servidor (referencia a Bitwarden), nunca en el navegador ni en el repositorio.
3. Confirmación explícita por orden, verificación de la cuenta y confirmación del instrumento y del contrato.
4. Mismas reglas de riesgo, más un límite propio de la cuenta real.
5. Control de duplicados, validación del estado de la orden contra el broker y reconexión.
6. Freno de emergencia que cancele órdenes abiertas.
7. Registro completo y auditoría.
8. Ningún agente puede habilitarlo ni enviar órdenes.
