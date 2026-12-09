# Salud del sistema

Pantalla: **Central → Evolución** (Salud). Cálculo: `healthOf()` y `healthSummary()` en `core/evolution.ts`, sobre datos reales (`collectMetrics`).

## Estados
Operativo · Degradado · Sin conexión · Error · Falta configurar · Mantenimiento.

**Nunca** se muestra operativo algo no conectado.

## Componentes
| Grupo | Componente | Regla |
|---|---|---|
| Infraestructura | Base de datos | Error si no responde; degradado si tarda más de 500 ms |
| Infraestructura | Worker | Falta configurar si nunca latió; sin conexión si pasó más de 15 min |
| Infraestructura | Copias de seguridad | Falta configurar si nunca hubo; error si la última falló; degradado si tiene más de 48 h |
| IA | Proveedor de IA | Falta configurar si no hay clave (los motores propios siguen) |
| Integraciones | Cada una | Error si su último intento falló; mantenimiento si no tiene API oficial |
| Procesos programados | Cada trabajo | Sin conexión si no hay worker; error con ≥ 50 % de fallas; degradado con más del 10 % o atrasado |
| Datos | Datos de mercado | Degradado o error según cuántas series tienen error o están atrasadas |

**Resumen:** error si fallan la base o el worker; degradado si el worker no está, o si algo tiene error o está degradado.

## Hoy
Sin servidor desplegado:
- worker, procesos y copias figuran como **«Falta configurar»**;
- el resumen es **degradado**.

Es lo correcto: no hay monitoreo continuo hasta desplegar (`DEPLOYMENT.md`).

## Alertas
- El proceso diario avisa (notificación interna a los dueños) cada mejora nueva de prioridad 1. Por ejemplo, el worker caído o un aviso de seguridad crítico.
- Sin email ni mensajes externos.

## Relación con observabilidad
Ver `OBSERVABILITY.md`: logs estructurados, `job_run`, latidos. Esta pantalla los lee; no agrega otro sistema de monitoreo.
