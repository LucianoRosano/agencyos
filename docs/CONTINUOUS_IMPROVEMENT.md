# Motor de mejora continua

Pantalla: **Central → Evolución** (`/central/evolucion`), con:
- ficha de cada mejora: `/central/evolucion/[id]`;
- informe semanal: `/central/evolucion/informe`;
- radar: `/central/evolucion/radar`.

Código:
- `core/evolution.ts` (puro, probado);
- `modules/evolution/{service,queries,metrics,deps,jobs}.ts`;
- agente `continuous_improvement` en la Central;
- herramienta MCP `ver_evolucion`.

## No duplica lo que ya existía
Reutiliza estas piezas en vez de crear sistemas paralelos:
- **Corridas de agentes:** `agent_run` (costos, tokens, errores).
- **Latido del worker:** `worker_heartbeat`.
- **Trabajos:** `job_run`.
- **Copias de seguridad:** `backup_copy`.
- **Integraciones:** `integrationStates()` (tabla `integration` y claves configuradas).
- **Series de mercado:** `trading_series` (estado, último error y última actualización).
- **Notificaciones** (`notify`), **actividad y outbox** (`recordEvent`) y la **papelera**.

## Qué mira (`collectMetrics`)
- base de datos (latencia);
- worker;
- copias de seguridad;
- proveedor de IA;
- integraciones (y qué agentes las necesitan);
- procesos programados (corridas, fallas, demora, atraso);
- agentes de IA (fallas, intervención humana, costo, tope mensual, modelo);
- motores propios;
- dependencias (último informe);
- series de datos de trading.

## Qué propone (`detectImprovements`)
Cada propuesta es concreta y sale de un dato observado. Tiene una **huella** (fingerprint) para no duplicarla.

| Huella | Cuándo |
|---|---|
| `worker:down` | El worker nunca se registró o dejó de latir |
| `job_failures:<job>` / `job_slow:<job>` | Un proceso falla seguido o tarda mucho más que su mediana |
| `ai_failures:<agente>` | Un agente falla en una proporción alta de ejecuciones |
| `ai_budget:<agente>` | Un agente usó gran parte de su tope mensual |
| `ai_model:<agente>:<modelo>` | Un modelo caro con tareas cortas: **probar** uno más barato (no cambiarlo) |
| `integration:<clave>` / `integration_error:<clave>` | Una integración que agentes necesitan está sin configurar o da error |
| `dep_vuln:<paquete>` / `dep_deprecated:` / `dep_major:` | Avisos de seguridad, paquete obsoleto o versiones mayores atrás |
| `data:<proveedor>:<serie>` | Una serie de mercado no se actualiza |
| `backups:stale` | La última copia correcta tiene más de 2 días |

Cada mejora tiene los 12 campos pedidos:
1. problema;
2. situación actual;
3. propuesta;
4. justificación;
5. beneficio;
6. costo estimado;
7. complejidad;
8. riesgos;
9. dependencias;
10. prioridad;
11. plan;
12. verificación.

Además guarda la **evidencia** (los números) y la **línea de base**, para comparar después.

## Ciclo de vida
Estados: descubierta → investigando → propuesta → aprobada → en desarrollo → probando → lista → desplegada / descartada / postergada.

- **Solo una persona** puede pasar a aprobada, en desarrollo, probando, lista, desplegada, descartada o postergada. El sistema (worker, agentes, MCP) recibe `forbidden`.
- **Descartar** exige el motivo. **Postergar** exige la fecha de revisión.
- **Memoria (no repetir):**
  - una descartada solo vuelve si la evidencia cambió y pasaron 30 días, o si empeoró la prioridad;
  - una postergada vuelve en su fecha;
  - una desplegada que se vuelve a detectar reabre con la nota «el problema sigue».
- Lo que deja de detectarse queda marcado como resuelto (con fecha).
- Las aprendizajes y notas de la decisión se guardan en la ficha.

## Cuándo corre
| Proceso | Horario (AR) | Qué hace |
|---|---|---|
| `evolution-daily` | 06:40 | Revisa salud y propuestas; avisa solo prioridad 1 nueva |
| `evolution-weekly` | lunes 07:10 | Dependencias → radar → revisión → informe semanal → aviso |
| Botones en la pantalla | a pedido | Revisar ahora, revisar dependencias, armar informe |

**Importante:** esos horarios corren solo con el worker desplegado. Hoy **no hay servidor**, y la pantalla lo muestra como «Falta configurar». **No hay monitoreo continuo** hasta desplegarlo.

## Niveles de autonomía
1. **Análisis** (sin aprobación): medir, detectar, proponer, informar, revisar dependencias.
2. **Desarrollo aislado:** rama aparte y reversible. Lo hace Claude Code en sesiones como esta, no el servidor.
3. **Aprobación humana:** desplegar, infraestructura, permisos, borrar datos, costos, acciones financieras, trading real, comunicaciones externas.

El sistema **no puede elevar su propio nivel**: no existe ninguna acción que lo cambie.

**No ejecuta código generado** en el servidor.

## Lo que no hace (todavía)
- **Benchmark de modelos de IA sobre tareas reales:** necesita proveedor de IA y presupuesto aprobado.
- **Optimización y versionado de prompts con pruebas A/B:** el versionado de agentes existe en la Central, pero la comparación automática no.
- **Correcciones automáticas:** nunca en producción. En desarrollo las hace Claude Code con revisión.
- **Investigación tecnológica autónoma en la web:** el radar se alimenta de las dependencias y de lo que cargás. El agente `ai_scout` existente propone con IA cuando haya clave.
