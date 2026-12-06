# 20 · AGENCYOS como sistema operativo personal de IA — auditoría y arquitectura

**Fecha:** 06/12/2026 · vigésima vuelta · pedido: «Master prompt — expansión integral de mi agencia de IA».

Este documento es la **fase 1** del pedido: qué existe, qué falta, qué se puede mejorar y cómo se expande sin romper nada.
Precedencia: este documento no reemplaza a CLAUDE.md ni a los docs 03/07/08; los complementa.

---

## 1. Auditoría: qué hay hoy

### 1.1 Arquitectura
- Monorepo pnpm: `packages/core` (funciones puras, permisos, dinero, fechas), `packages/db` (Drizzle, 46+ tablas, migraciones 0000–0029),
  `packages/modules` (casos de uso por módulo), `packages/ui` (design system), `packages/pdf` (HTML → PDF), `apps/web` (Next.js 16) y
  `apps/worker` (pg-boss, ~40 trabajos programados en hora argentina con lease para no duplicar).
- Capas: UI → Server Action → `service.ts` (assertCan, Zod, transacción, `recordEvent`) → base. Multi-espacio con `scoped()`.
- Seguridad: 2FA obligatorio, passkeys, auditoría inmutable, papelera, CSP con nonce, rate limiting, secretos cifrados (AES-GCM),
  copias de seguridad cifradas y verificadas cada noche.

### 1.2 «Agentes» que ya existen (no se duplican)
| Qué pide el master prompt | Qué ya existe y se reutiliza |
|---|---|
| Agentes con modelo, herramientas, permisos, costos e historial | **/ia**: 9 agentes internos (Business, PM, Web Architect, Content, SEO, QA, Code Reviewer, Research, Repo) sobre el **mismo servidor MCP**, con alcances por agente, aprobaciones, tope por ejecución y mensual, trazas paso a paso (`agent_run`, `agent_step`), tokens y costo. Requieren la API key de Anthropic (⏳). |
| Claude externo sin costo | **Servidor MCP** (`/mcp`) con 46 herramientas y alcances (`read:all`, `read:investments`, `write:tasks`, `propose:*`…). |
| Ejecución supervisada de código | **Centro de control** (`/control`): objetivos con plan aprobado, pasos riesgosos con OK, revisión final (Claude Code en la PC). |
| Quant Research | **Estrategias** (`/inversiones/estrategias`): backtest sin mirar el futuro, genético, walk-forward, Monte Carlo, parámetros vecinos, contra el azar con Bonferroni, costos dobles, código Pine/Python, seguir señales con aviso. |
| Portfolio Manager | **Inversiones**: cartera, TIR, análisis ponderado por tiempo, riesgo, correlación, concentración, exposición por sector/región/moneda, salud 0–100, dividendos, simulador Monte Carlo, probar carteras, vivir de rentas, diario y gestión de riesgo. |
| Macro / dólar | **Divisas**: 7 dólares, brecha, nivel real, inflación, riesgo país, tasa real, impacto en 28 rubros. **Mercado**: termómetro miedo/codicia, referencias (S&P, Nasdaq, VIX, tasa 10 años, oro). |
| Crypto | CoinGecko (precios, capitalización), miedo y codicia cripto, estudiar cualquier cripto. |
| CFO | **Negocio** (KPIs, pipeline, rentabilidad por cliente, capacidad, metas), **Finanzas** (libros, cuentas, por cobrar/pagar, abonos, reportes, Excel). |
| COO / Task Manager | **Proyectos**, **Tareas** (carga semanal), **Hoy**, **Revisión semanal**, **Bandeja**. |
| Personal OS | **Vida** (hábitos, metas, personas, papeles, presupuesto, rueda), **Calendario**, **Notas**. |
| Knowledge Manager / Knowledge Graph | **Cerebro**: búsqueda de texto completo en español, documentos PDF/Word, grafo 2D/3D, «Preguntar al Cerebro», relacionados. |
| Decision Journal | **¿Conviene?** (venta, compra, cuotas, negocio; veredicto, revisión y aprendizaje) + decisiones de proyectos. |
| Academic | **Facultad**: materias, evaluaciones, cuenta regresiva, plan de estudio → tareas. |
| Workflow engine | **Automatizaciones** (eventos, programadas, condiciones, 6 acciones, webhooks firmados) + worker. |
| Informes | **Informes** PDF de 15 áreas, resumen diario (8:00), cierre del día, resumen semanal (lunes), resumen de inversiones (sábados). |
| Observabilidad | logs JSON, `/api/health`, `/api/metrics`, OpenTelemetry opcional, trazas de agentes. |
| Comercio / stock | **Comercios (SaaS)**: punto de venta, stock, pedidos, fiado, caja, estadísticas. |
| Cybersecurity / DevOps | Monitoreo de sitios (uptime, SSL, dominios, versiones de WordPress y plugins), checklist de seguridad, backups, runbooks. |

### 1.3 Huecos detectados
1. **No hay un centro**: cada módulo vive aparte; no existe un tablero único ni una forma de «pedirle algo al sistema» y que lo reparta.
2. **No hay registro de agentes por departamento**: los 9 agentes de IA están solos; las capacidades deterministas (comité, CFO, etc.) no figuran como agentes.
3. **Sin memoria compartida con alcance** (personal, negocio, proyecto, departamento, tarea).
4. **Sin registro de integraciones** con su estado (configurada, pública, pendiente).
5. **Observabilidad del worker**: los trabajos solo quedan en logs; no hay historial consultable de ejecuciones y errores.
6. **Tus negocios** (Librería Uno, Sofía Casa Editorial, Bellezatecnia) no existen como entidades: no hay dónde cargar resultados, competencia ni proveedores, ni conector WooCommerce.
7. **Inteligencia externa**: no hay fuentes de noticias por tema (mundo, Argentina, tecnología, IA, ciberseguridad, importación) con fecha, fuente y relevancia.
8. **Comité de inversión**: las piezas (técnico, cuant, macro, riesgo, cartera) existen pero nadie las junta en un informe con desacuerdos.
9. **Investigaciones, oportunidades e informes ejecutivos/mensuales** no existen como flujo guardado.
10. **Decisiones**: ¿Conviene? no compara alternativas con criterios ni mide cuánto acertás (calibración).

---

## 2. Principios de la expansión
1. **Motores antes que chatbots.** Cada agente es una de tres cosas: un **módulo** existente (enlace), un **motor determinista** nuevo (cálculos con tus datos y fuentes públicas, costo cero) o un **agente de IA** (LLM con herramientas MCP, con tope de gasto). Así la agencia funciona hoy, sin API key, y la IA suma cuando la cargues.
2. **Nada inventado.** Sin datos de ejemplo: todo sale de tus datos o de fuentes públicas citadas con fecha. Lo que necesita una cuenta o clave queda **identificado como «pendiente de configuración»** con lo que falta.
3. **Humano en el bucle.** Ningún agente compra, vende, transfiere, factura, publica ni escribe a clientes. Lo que excede su nivel queda en **Aprobaciones**.
4. **Ningún agente cambia sus permisos.** La configuración de agentes solo la cambia el dueño o un admin desde la UI; no hay herramienta MCP para hacerlo.
5. **Datos externos = no confiables.** Noticias, páginas y documentos se guardan y se muestran como datos; a los modelos les llegan dentro de `<datos_no_confiables>`.
6. **Compatibilidad.** Solo migraciones que agregan tablas/columnas o amplían un `check`; nada destructivo.

## 3. Arquitectura central (fase 2)

```
                 ┌──────────────── Central (/central) ────────────────┐
 pedido ──► Orquestador ─► ruteo por departamento ─► subtareas          │
                 │            │                       │                  │
                 │       motores (gratis)      agentes IA (con tope)     │
                 │            │                       │      tareas humanas
                 ▼            ▼                       ▼                  │
          informe de la misión (contradicciones, fuentes, próximos pasos)│
                 └───────────────────────────────────────────────────────┘
  Registro de agentes · Memoria compartida (en el Cerebro) · Integraciones · Observabilidad (job_run + agent_run)
```

- **Registro de agentes** (`packages/modules/src/agency/registry.ts`): 8 departamentos y sus agentes con departamento, especialidad, motor (`module` / `engine` / `ai`), **nivel de autonomía 1–4**, herramientas, integraciones que necesita, estado calculado, costo e historial.
- **Niveles de autonomía:** 1 Investigación (lee y presenta) · 2 Planificación (crea planes, tareas, propuestas) · 3 Ejecución controlada (operaciones reversibles autorizadas, vía Aprobaciones) · 4 Automatización programada (procesos ya aprobados en el worker).
- **Orquestador / misiones** (`agency_mission`, `agency_mission_task`): un pedido se divide en subtareas por departamento (ruteo por vocabulario, editable antes de ejecutar). Los motores corren al instante; los agentes de IA se encolan si hay clave (si no, quedan «falta la API key»); lo que requiere una persona se convierte en tarea. El informe junta resultados y **marca contradicciones** cuando los veredictos de dos motores se oponen.
- **Memoria compartida** (`agency_memory`): alcance personal, negocio, proyecto, departamento o tarea (con vencimiento). Se indexa en el **Cerebro** (misma búsqueda en español), así «Preguntar al Cerebro», los agentes y Claude por MCP la recuperan. Búsqueda semántica con embeddings: ⏳ pendiente (requiere proveedor de embeddings); hoy es texto completo con sinónimos y prefijos.
- **Base de conocimiento:** el Cerebro existente (notas, documentos, decisiones, conversaciones, proyectos, clientes) más memoria, investigaciones y oportunidades.
- **Workflow engine:** Automatizaciones + worker (sin cambios de motor); se suman trabajos de informes, inteligencia y escáner de oportunidades.
- **Integraciones** (`agency/integrations.ts`): catálogo con estado real (configurada / pública sin clave / pendiente), qué habilita y cómo configurarla.
- **Observabilidad:** tabla `job_run` (cada trabajo del worker: duración, resultado, error; se purga a los 30 días) + `agent_run`/`agent_step` + tareas de misiones → pantalla con errores, tiempos, tokens, costo y uso de herramientas.

## 4. Departamentos (fase 3)
| Departamento | Agentes (motor) |
|---|---|
| **Central Intelligence** | Chief of Staff (motor: prioridades de Hoy + pendientes), CEO (motor: informe ejecutivo), Orchestrator (motor: misiones), Strategic Advisor (IA) |
| **Finanzas y Quant** | Quant Research (módulo Estrategias), Portfolio Manager (módulo Análisis), Macro (módulo Divisas + Mercado), Crypto (módulo + estudiar), **Comité de inversión** (motor nuevo: fundamental, técnico, cuant, macro, riesgo y cartera → tesis, a favor, en contra, riesgos, escenarios, faltantes y conclusión; nunca opera) |
| **CEO Office** | CFO (motor: resultado del mes, márgenes, flujo de caja 90 días), COO (motor: atrasos, bloqueos, ineficiencias, carga), Business Analyst (módulo Negocio), Growth Strategist (IA), Competitive Intelligence (motor: precios contra la competencia), Business Development (motor: oportunidades) |
| **Mis negocios** | Librería Uno, Sofía Casa Editorial, Bellezatecnia y New Ventures: cada uno con su ficha, resultados mensuales, competencia, proveedores, ideas, viabilidad y su equipo de agentes según el rubro. **WooCommerce**: conector real (ventas, más vendidos, stock bajo) ⏳ hasta cargar las claves de cada tienda. ARCA/facturación: ⏳ investigación, nunca factura sola. |
| **AI & Tech Lab** | AI Researcher / AI Tools Scout (motor: canal de inteligencia IA con GitHub y Hacker News), Automation Engineer (módulo Automatizaciones/MCP), Software Architect y QA (IA: Code Reviewer, QA), Cybersecurity (motor: vulnerabilidades explotadas de CISA cruzadas con tus sitios WordPress), DevOps (módulo Monitoreo + copias), Data Engineer (observabilidad), AI Benchmarking (⏳ necesita claves de cada proveedor) |
| **Personal OS** | Personal Chief of Staff, Calendar, Task Manager, Goal Tracker, Knowledge Manager, Decision Journal, Research Assistant, Shopping Analyst (matriz de decisión) — reutilizan Hoy, Calendario, Tareas, Vida, Cerebro y ¿Conviene? |
| **Academic Intelligence** | Facultad + Tutor (IA, ⏳ clave) |
| **Global & Market Intelligence** | World, Argentina, Tech, AI, Startups, Market Research, Cyber Threat, Import: **canales de inteligencia** con fuentes públicas (Google Noticias, Hacker News, arXiv, GitHub, CISA KEV), fecha, fuente, confiabilidad y relevancia según tus temas. Alibaba/1688: ⏳ sin API pública; se cubre con noticias de importación y la calculadora de costo de importación. |

## 5. Sistemas avanzados (fase 4)
- **Command Center** (`/central`): un tablero con negocios, patrimonio, finanzas del mes, tareas y proyectos, agenda, objetivos, alertas, inteligencia, agentes, automatizaciones e informes; paneles ocultables y reordenables.
- **Research Factory** (`/central/investigaciones`): tema → áreas → fuentes (Cerebro, noticias, Hacker News, arXiv, Wikipedia) → confiabilidad por fuente → contraste por área (cuántas fuentes y editores independientes, posibles contradicciones) → síntesis (agente Research si hay clave; si no, tus conclusiones) → informe PDF.
- **Opportunity Scanner** (`/central/oportunidades`): detectores sobre tus datos (precios contra la competencia, proveedores más baratos, clientes sanos sin proyecto, activos en precio de compra) + manuales + desde noticias e investigaciones; cada una con descripción, fundamento, potencial, riesgos, costo estimado y próximos pasos.
- **Decision Intelligence**: ¿Conviene? suma **«Comparar alternativas»** (matriz con criterios y pesos, riesgos, predicción con confianza) e **«Importar un producto»** (costo puesto en Argentina y margen); al registrar cómo salió, mide **cuánto acertás** (calibración).
- **Knowledge Graph**: el grafo del Cerebro incorpora memoria, investigaciones y oportunidades.

## 6. Informes (fase 5)
Informe **diario**, **semanal** (ejecutivo de CEO Office) y **mensual** (patrimonio, resultados, productividad, objetivos, decisiones, oportunidades), guardados, consultables en `/central/informes` y descargables en PDF. Avisos al generarse.

## 7. Pendiente de configuración (identificado en la UI)
| Integración | Habilita | Cómo |
|---|---|---|
| API key de Anthropic | agentes de IA, síntesis de investigaciones, Strategic Advisor, Tutor | /ia (con tope mensual) |
| WooCommerce de cada tienda | ventas, más vendidos y stock bajo automáticos | ficha del negocio → «Conectar WooCommerce» (clave de consumidor de solo lectura) |
| Embeddings | búsqueda semántica | futuro proveedor; hoy texto completo |
| OpenAI / Google / modelos locales | AI Benchmarking | futuro |
| ARCA (facturación) | investigación de automatización | nunca factura sin tu OK |
| Alibaba / 1688 | catálogos de fabricantes | sin API pública |
| n8n | flujos externos | webhooks entrantes/salientes ya existen |

## 8. Plan de implementación
1. Auditoría (este documento). ✅
2. Arquitectura central: registro, memoria, misiones, integraciones, observabilidad.
3. Departamentos: comité de inversión, mis negocios + WooCommerce, inteligencia.
4. Sistemas avanzados: investigaciones, oportunidades, decisiones, grafo.
5. Informes diario, semanal y mensual con PDF y avisos.
6. Navegación: grupo nuevo «Central», Ctrl+K y mapa.
7. Pruebas: unitarias, integración (permisos, aislamiento, sin duplicados), e2e en celular y escritorio, claro y oscuro, axe.

Siguientes vueltas: Facultad con temas y progreso, macro y cripto avanzados (derivados, on-chain, DeFi), paper trading de estrategias contra lo esperado, benchmarking de modelos, búsqueda semántica.
