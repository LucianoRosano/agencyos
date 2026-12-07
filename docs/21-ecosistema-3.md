# 21 · Ecosistema 3.0 — auditoría, diagnóstico y plan

**Fecha:** 07/12/2026 · Pedido: «MASTER DEVELOPMENT PROMPT — AI Corporate Ecosystem 3.0». Continúa `docs/20-sistema-operativo-ia.md`.
Regla de esta vuelta: **expandir, no reconstruir**. Nada se marca como hecho por tener pantalla: cada módulo necesita servicio, persistencia, validación, permisos, pruebas y documentación.

## 1. Auditoría (verificada en el código, no por nombres)

Stack: monorepo pnpm · Next.js 16 (App Router, Server Actions) · PostgreSQL 16 + Drizzle (30 migraciones, ~150 tablas) · pg-boss (worker) · Better Auth (2FA obligatorio, passkeys) · MCP propio (54 herramientas, tokens con alcance) · Vitest (727 tests) · Playwright (41 flujos, 4 proyectos) · PDF con Chromium.

### 1.1 Completamente implementado (servicio + datos + UI + pruebas)
| Área pedida | Dónde está | Nota |
|---|---|---|
| Central, misiones, contradicciones | `modules/agency/missions.ts`, `/central` | Ruteo por pedido, plan editable, motores sin costo, IA solo con clave. |
| Registro de agentes y departamentos | `modules/agency/registry.ts` | 52 agentes, 8 departamentos, autonomía 1–4. **Falta** nivel 5, evaluaciones y presupuesto por agente no-IA. |
| Memoria compartida | `modules/agency/memory.ts` | Alcances negocio/departamento/proyecto/temporal/personal. **Falta** «por agente». |
| Comité de inversión (debate de 6 miradas) | `core/committee.ts` | Debate **solo de inversiones**, determinista. |
| Cartera, mercados, estrategias (tipo StrategyQuant), diario y riesgo, rentas | `modules/invest`, `modules/strategy`, `modules/market` | Finance Center ya existe en Inversiones. |
| Divisas y macro | `modules/fx` | Dólar, inflación, riesgo país, impacto por rubro. |
| CRM completo | `modules/crm` | Pipeline, salud de clientes, interacciones, respuestas rápidas. Es de la **agencia**; los negocios propios están en `ventures` y los comercios en `shop`, sin mezclar. |
| Comercios (stock, ventas, clientes) | `modules/shop` | Datos reales para predicción de stock y ventas. |
| Mis negocios | `modules/ventures` | Mes a mes, competencia, proveedores con calificación, precios, viabilidad, WooCommerce. |
| Automatizaciones (motor de workflows) | `modules/automations` | Eventos, programadas, condiciones, reintentos, anti-bucle, webhooks firmados, modo prueba. **Es el Workflow Engine**: no se duplica. |
| Aprobaciones | `modules/approvals` | Cola humana para lo que excede permisos (MCP e IA). |
| Notificaciones | `modules/notifications` | Deduplicación por `dedupeKey`, prioridades, horario de descanso, push. |
| Monitoreo de sitios | `modules/monitoring` | Uptime, SSL, dominios, WordPress. |
| Copias de seguridad | `modules/backups` | Cifradas, verificadas, retención, recuperación sin pisar. **Es el Backup & Recovery Manager.** |
| Observabilidad | `/central/observabilidad`, `job_run`, `agent_run`, `agent_step` | Trabajos, ejecuciones, tokens, costo por ejecución. |
| Informes diario/semanal/mensual + PDF | `modules/agency/reports.ts` | Con datos reales. |
| Investigaciones con fuentes | `modules/research` | Confiabilidad, contraste, PDF. |
| Oportunidades | `modules/agency/opportunities.ts` | Escáner sobre datos reales. |
| Inteligencia (noticias) | `modules/intel` | RSS públicos, puntaje, «te afecta». |
| Objetivos de desarrollo con plan y aprobación | `modules/devos` (`goal`, `goal_step`, `goal_event`) | Hoy pensado para que **un agente externo** (Claude Code por MCP) ejecute objetivos de código. Base para Objective-Driven Intelligence. |
| ¿Conviene? (evaluar decisiones) | `core/decide.ts` | Venta, compra, cuotas, negocio nuevo. Base para Negotiation/Real Estate. |
| Vida, Facultad, activos técnicos, suscripciones | `modules/life`, `study`, `assets`, `finance` | Cubren gran parte de Education Planner y Personal Asset Manager. |
| Cerebro (conocimiento) | `modules/brain` | Notas, documentos, índice de texto completo en español con fuentes. |

### 1.2 Parcial
- **Búsqueda semántica:** el Cerebro usa texto completo (`tsv`), no embeddings. Embeddings = integración pendiente (`agency/integrations.ts`).
- **Costos de IA:** se registran por ejecución (`agent_run.cost_usd`, tokens, modelo) y hay tope mensual por agente, pero **no hay vista por proveedor/modelo/departamento, tendencia, presupuesto global ni recomendación de modelo**.
- **Objetivos:** sin subobjetivos, indicadores, presupuesto, fecha límite, negocio, pausa ni límite de iteraciones; el plan lo escribe el agente externo, la Central no lo arma.
- **Debate:** existe solo para inversiones (comité). No hay debate genérico para decisiones de negocio.
- **Monitoreo:** cada fuente avisa por su lado (sitios, backups, trabajos, IA); **no hay un centro único** con incidentes agrupados y seguimiento.
- **Proveedores:** hay contactos de tipo proveedor con calificación y relevamiento de precios, pero **no hay cotizaciones comparables, órdenes de compra ni costo de importación**.

### 1.3 Solo visual / pendiente de configuración (declarado así en la UI)
- Agentes de IA (ocultos o «pendiente de configuración» hasta cargar la API key de Anthropic).
- OpenAI, Gemini, embeddings, ARCA, Alibaba/1688, reseñas de Google: **no existen integraciones** y así lo muestra Central → Integraciones.

### 1.4 Duplicaciones a evitar
- Workflow Engine = Automatizaciones. Backup Manager = Copias de seguridad. Finance Center = Inversiones + Divisas + Finanzas. Personal Asset Manager = Activos técnicos + suscripciones + papeles de Vida. Education Planner = Facultad + metas de Vida. Knowledge Base = Cerebro + Biblioteca. **Se enlazan desde los centros, no se rehacen.**
- Digital Twin y Scenario Planning: **un solo motor** de simulación (escenarios, sensibilidad, comparación) con modelos de negocio y personales.

### 1.5 Problemas de arquitectura detectados
1. **Subconsultas SQL sin calificar** (`${tabla.id}` en una consulta de una sola tabla se escribe `"id"` y se resuelve contra la subconsulta). Ya corregido en misiones e investigaciones; revisado el resto (las demás usan joins y salen calificadas).
2. **Política de autonomía repartida**: niveles en el registro, permisos en `core/permissions`, aprobaciones en `approvals`. Falta un punto único que diga qué puede hacer cada nivel (y el nivel 5).
3. **Presupuesto de JS por ruta** al límite en algunas pantallas: todo lo nuevo va con formularios diferidos y textos fuera de `L`.
4. **Sin nuevas dependencias necesarias** para esta etapa: los modelos estadísticos se implementan en `core` (TypeScript puro, probados), sin servicios externos ni costo.

## 2. Plan técnico de expansión (prioridad por valor real y por qué se puede probar hoy)

| Prioridad | Módulo | Decisión |
|---|---|---|
| P0 | **Gobernanza** (nivel 5 y política única) | `core/autonomy.ts`: qué acción admite cada nivel; los servicios nuevos la consultan. |
| P0 | **Objective-Driven Intelligence** | Extiende `goal` (no tabla nueva): subobjetivos, negocio, indicadores, presupuesto, fecha, pausa, iteraciones con tope. La Central **interpreta** el objetivo, arma el plan (investigación, oportunidades, riesgos, escenarios, estrategia, proyecto y tareas), lo ejecuta paso a paso con motores y deja lo humano como tareas y aprobaciones. |
| P0 | **Simulador (Gemelo digital + Planificación de escenarios)** | `core/twin.ts`: modelo de negocio con línea base **real** (meses cargados) y supuestos explícitos; escenarios pesimista/base/optimista, sensibilidad (qué variable pesa más), comparación e historial. |
| P0 | **Predicciones** | `core/forecast.ts`: suavizado exponencial (Holt) y estacional ingenuo elegidos por backtest; intervalos; detección de anomalías (MAD); precisión medida y **comparación con lo real** cuando llega el dato. Fuentes: ventas de negocios, finanzas, comercios (stock y reposición). |
| P0 | **Riesgos e incidentes + Centro de monitoreo** | Matriz 5×5, planes de contingencia, registro de incidentes con línea de tiempo; el centro junta señales reales (sitios caídos, copias fallidas, trabajos con error, ejecuciones de IA fallidas, stock crítico) agrupadas, con gravedad y sin repetidos. |
| P0 | **Compras y proveedores** | Cotizaciones comparables con puntaje de criterios explícitos, órdenes de compra (registro, nunca envía nada), estimador de costo de importación con supuestos editables. Alibaba/1688 = pendiente de configuración. |
| P1 | Debate multiagente genérico | Roles con consignas opuestas y regla anti-confirmación; requiere IA (con clave). Datos y riesgos aportados por motores. |
| P1 | API & Cost Intelligence | Costos por proveedor/modelo/agente/departamento, tendencia, presupuesto global y recomendación de modelo por complejidad. |
| P1 | Centros (Command, Agents, Intelligence, Operations, Knowledge, Finance, Personal) | Navegación por centros que reúne lo existente; sin pantallas duplicadas. |
| P1 | Autoevaluación | Casos de prueba versionados para motores y agentes, puntaje objetivo e historial; las mejoras se proponen y las aprueba una persona. |
| P2 | Legal y normativa, reputación, clientes (reseñas), auditor de conocimiento, I+D, inmobiliario, energía, negociación, marketing, producto | Se documentan como pendientes con lo que necesita cada uno (fuentes oficiales verificadas, credenciales). |

Seguimiento vivo: `docs/ESTADO.md` (hecho / en curso / siguiente) y `docs/PENDIENTES-LUCIANO.md`.
