# Estado de implementación

Resumen corto y verificable. El detalle vuelta por vuelta está en `docs/ESTADO.md`; lo que depende de Luciano, en `docs/PENDIENTES-LUCIANO.md`.

Leyenda: ✅ hecho y probado (unit/integración + e2e en celular y escritorio, oscuro y claro) · 🟡 parcial · ⏳ listo, falta una credencial · ⬜ no hecho.

## Producto vendible (doc 24) — 21/12/2026
| Qué | Estado | Pruebas |
|---|---|---|
| Marca de cada negocio en todo lo que ve un cliente (presupuestos, portal, invitaciones, mails, legales, login, IA, MCP, repositorios, automatizaciones) | ✅ | integración `quotes`, unit `email-html` |
| 29 módulos en 6 grupos que se apagan (sin borrar nada) | ✅ | e2e 53, accesibilidad de todas las rutas |
| Bienvenida con perfiles de uso; el dueño llega apenas activa el 2FA | ✅ | integración `onboarding`, e2e 53 y primer ingreso |
| Primeros pasos en Hoy que se tildan solos | ✅ | integración `onboarding` |
| Ayuda en cada pantalla («?»), `/ayuda` con buscador, guías, glosario y preguntas | ✅ | unit `help` (ninguna sección sin ayuda), e2e 53 |
| Página del producto con pedido de demo a la Bandeja | ✅ (apagada por defecto, `PRODUCT_PAGE=1`) | integración `product-demo`, e2e 53 |
| Alta propia, planes y cobro automático (SaaS multi-negocio) | ⬜ | — |
| Factura electrónica ARCA | ⬜ | — |

## Vida inteligente (doc 22) — 08/12/2026
| Fase | Qué | Estado | Pruebas |
|---|---|---|---|
| 1 | Auditoría y arquitectura | ✅ | — |
| 2 | Mi día, Semana, Agenda, Ajustes | ✅ | e2e 43 |
| 3 | Diario cifrado, patrones, decisiones personales | ✅ | e2e 44 |
| 4 | Aprender + Facultad (repaso espaciado, simulacros) | ✅ | e2e 45 |
| 5 | Plata personal | ✅ | e2e 46 |
| 6 | Salud (permiso `health`) | ✅ | e2e 47 |
| 7 | Hogar y DIY | ✅ | e2e 48 |
| 8 | Experiencias y viajes | ✅ | e2e 49 |
| 9 | Perfil validable | ✅ | unit `lifeintel`, integración `life-intel`, e2e 50 |
| 10 | Oportunidades (hacer, descansar, soltar) | ✅ | ídem |
| 11 | Equilibrio | ✅ | ídem |
| 12 | Integración | 🟡 | Hecho: Mi día «Fuera del trabajo», Semana «Tu semana, con tus datos», Central, MCP `ver_vida_inteligente`, privacidad por módulo y exportación. No hecho a propósito: avisos nuevos y trabajos del worker. |

## Trading & Market Intelligence (doc 23) — 09/12/2026
| Fase | Qué | Estado | Pruebas |
|---|---|---|---|
| 1 | Auditoría, arquitectura y fuentes | ✅ | — |
| 2 | Terminal: gráficos, temporalidades reales, 31 indicadores, 16 dibujos, listas, espacios | ✅ | unit `trading-core`, e2e 51 |
| 3 | Forex: sesiones, fortaleza, correlaciones, lote y pip | 🟡 | Hecho con BCE (diario) y CSV. Bid/ask y spread: ⏳ OANDA |
| 4 | Futuros: contratos, vencimientos, rollover, continuas | 🟡 | Especificaciones y vencimientos ✅; intradía en vivo ⏳ licencia CME; márgenes: no disponible |
| 5 | Estructura, varias temporalidades, patrones, régimen | ✅ | Volume Profile y order flow ⬜ (necesitan ticks) |
| 6 | Macro, COT y noticias oficiales | 🟡 | FRED, CFTC y RSS ✅; consenso del calendario y agencias ⏳ pagas |
| 7 | Agentes y debate | 🟡 | Motores propios + MCP ✅; narrativa y debate con IA ⏳ API key |
| 8 | Estrategias, backtest, validación, Arena | ✅ | unit `trading-sim`, integración `trading`, e2e 51. Python ⬜ (sandbox) |
| 9 | Papel, diario, conducta, repaso y academia | ✅ | integración `trading`, e2e 51 |
| 10 | Riesgo: calculadora, reglas que bloquean, freno | ✅ | unit e integración |
| 11 | Brokers | ⬜ | Solo investigación (`API_INTEGRATIONS.md`). Operación real no existe |
| 12 | Integración: Central, MCP, alertas, centro de mando | ✅ | integración `trading` (MCP con y sin alcance) |

## Mejora continua — 09/12/2026
| Fase | Qué | Estado |
|---|---|---|
| 1 | Auditoría (reutiliza observabilidad, agentes, integraciones, copias) | ✅ |
| 2 | Salud del sistema | ✅ (unit `evolution`, e2e 52) |
| 3 | Propuestas con evidencia y ciclo de vida | ✅ |
| 4 | Radar tecnológico | ✅ (manual + dependencias en uso; búsqueda con IA ⏳) |
| 5 | Rendimiento de agentes | 🟡 (métricas observables; valoración de calidad y banco de prompts ⬜) |
| 6 | Calidad (pruebas) | ✅ (CI ya existente; el informe la referencia) |
| 7 | Desarrollo autónomo | 🟡 (lo hace Claude Code en ramas; el servidor no ejecuta código) |
| 8 | Costos | ✅ (costo por agente, tope mensual, propuestas de modelo más barato) |
| 9 | Conocimiento | 🟡 (memoria de la Central existente; vigencia automática ⬜) |
| 10 | Roadmap vivo e informe semanal | ✅ |

## Qué corre solo y qué no
- **Corre en el worker (pg-boss)**, cuando el worker está desplegado: avisos diarios de Vida existentes (hábitos, cumpleaños, papeles), resumen 8:00, outbox, copias de seguridad, precios de mercado, etc. (ver `apps/worker`).
- **Trading y mejora continua en el worker** (cuando esté desplegado): bajar velas, COT, revisar alertas, `evolution-daily`, `evolution-weekly`.
- **No corre solo**: perfil, oportunidades, equilibrio, briefing de Mi día y revisión semanal. Se calculan cuando abrís la pantalla o cuando Claude llama a la herramienta MCP.
- **Hoy no hay ningún servidor desplegado** (falta el VPS; ver `docs/PENDIENTES-LUCIANO.md`). Hasta entonces nada funciona 24/7.

## Resto del sistema
Ver `docs/ESTADO.md` → «Hecho» (núcleo, CRM, presupuestos, finanzas, notas y Cerebro, inversiones, divisas, estrategias, Central, ecosistema 3.0).
