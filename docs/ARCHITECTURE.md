# Arquitectura

Resumen de la implementación real (la spec de diseño está en `docs/03-arquitectura.md`; las diferencias se documentan en `docs/adr/`).

## Componentes
```
Navegador / PWA ──HTTPS──► Caddy ──► apps/web (Next.js 16)
                                       ├─ UI (RSC + Server Actions)
                                       ├─ /api/auth/*  (Better Auth)
                                       ├─ /mcp         (servidor MCP, Streamable HTTP)
                                       ├─ /api/presupuestos/[id]/pdf, /api/exportar, /api/calendario/ical/[token], /api/health
                                       └─ proxy.ts     (CSP con nonce, HSTS)
                  apps/worker (pg-boss) ── outbox, vencimientos, resumen diario, purga
                  PostgreSQL ── datos + cola pg-boss + búsqueda (unaccent + pg_trgm + FTS)
```

## Capas
`app (UI/rutas)` → `Server Action` (`app/(app)/<ruta>/actions.ts`, envuelta en `run()`) → `packages/modules/src/<modulo>/service.ts` → `packages/db`.

Cada caso de uso: `assertCan(ctx, acción, recurso)` → Zod → transacción → `recordEvent()` (outbox `domain_event` + `activity`) → fila. Todas las consultas filtran con `scoped(tabla, ctx)` (workspace + excluye papelera/archivados).

| Paquete | Contenido |
|---|---|
| `packages/core` | dinero (BigInt en centavos), fechas ART, CUIT, recurrencia, permisos, errores/Result, validadores Zod, textos de enums. Seguro para el cliente. `core/events` (solo servidor): `recordEvent`, `audit`. |
| `packages/db` | esquema Drizzle (`src/schema/*.ts`), migraciones, cliente `pg`, UUIDv7. |
| `packages/modules` | `auth`, `setup`, `spaces`, `inbox`, `projects`, `tasks`, `trash`, `search`, `today`, `business`, `crm`, `quotes`, `finance`, `notes`, `brain`, `study`, `calendar`, `mcp`, `settings`, `approvals`, `notifications`, `activity`, `admin` (CLI). |
| `packages/ui` | design system: tokens oscuro/claro, componentes, gráficos SVG. |
| `packages/pdf` | HTML → PDF con Chromium (playwright-core), A4, Geist embebida. |

## Vida inteligente (doc 22)
Lo personal vive en `packages/modules/src/life/` (`plan`, `journal`, `learning`, `money`, `health`, `home`, `experiences`, `intel`) y sus motores puros en `packages/core/src/` (`lifeplan`, `home`, `experiences`, `lifeintel`).

```
lifeSnapshot(ctx)  ── junta lo que ya calculan Semana, Mi día, Hábitos, Metas, Diario, Aprender, Plata, Salud, Hogar y Experiencias
   │                   (solo de los módulos prendidos en Ajustes › Privacidad; salud además exige permiso `health`)
   ├─ deriveFacts()        → profile_fact como «sugerido» (nunca pisa lo validado ni revive lo descartado)
   ├─ scanOpportunities()  → hacer / descansar / soltar, con motivo; feedback en user_preference `life_opp_feedback`
   ├─ balanceDims/Score()  → equilibrio por dimensión; sin dato = sin puntaje; foto mensual en `life_balance_month`
   ├─ buildBriefing()      → Mi día › «Fuera del trabajo»
   └─ weeklyLifeReview()   → Semana › «Tu semana, con tus datos»
```

- **Todo se calcula al mirar** (pantalla o herramienta MCP). No hay ningún trabajo del worker para esto: nada corre 24/7.
- Un agente de solo lectura (`read:life`) ve lo mismo pero **no escribe**: no trae lo derivado al perfil ni guarda la foto del mes.
- Módulos apagados: ocultan su pestaña (`LifeHeader` filtra con `getLifeModules`) y no alimentan perfil, oportunidades, equilibrio ni briefing. Los datos no se borran.
- Exportar: `POST /api/vida/exportar` con la contraseña → JSON de todo lo personal (salud solo si podés leerla).

## Trading & Market Intelligence (doc 23)
Detalle: `docs/TRADING_INTELLIGENCE_ARCHITECTURE.md` y `docs/TRADING_ENGINE.md`.

```
core/trading/*     puro y probado: velas, indicadores, instrumentos, sesiones, tamaño, estadísticas, estructura,
                   régimen, backtest, validación, riesgo, diario, academia, alertas
modules/trading/*  providers (binance, ecb, fred, cftc, rss, csv) · data · service · queries · lab · sim · jobs
apps/web /trading  panel, terminal, mercados, forex, futuros, macro, estrategias, arena, repaso, academia, papel,
                   diario, riesgo, alertas, listas, datos
```

- Recurso `trading` (solo el dueño) y alcance MCP `read:trading` fuera de `read:all`.
- **No existe ningún camino de código hacia una orden real.**
- Las reglas de riesgo y el freno de emergencia los cambia solo una persona (`actor.type = "user"`).

## Mejora continua (Central → Evolución)
Detalle: `docs/CONTINUOUS_IMPROVEMENT.md`, `SYSTEM_HEALTH.md`, `TECHNOLOGY_RADAR.md`, `AGENT_PERFORMANCE.md`.

```
collectMetrics(ctx)  ── lee lo que ya existe: worker_heartbeat, job_run, agent_run, backup_copy, integraciones, trading_series, dependency_report
   ├─ healthOf()            → estado por componente (nunca «operativo» si no está conectado)
   ├─ detectImprovements()  → propuestas con huella (sin duplicar; memoria de lo descartado)
   ├─ agentScore()          → puntaje observable con 5+ ejecuciones
   └─ buildWeeklyReport()   → evolution_snapshot (hecho vs. recomendado)
worker: evolution-daily (06:40) · evolution-weekly (lunes 07:10) — solo con el worker desplegado
```

- Las decisiones (aprobar, descartar, desplegar) son humanas: el sistema recibe `forbidden`.
- No hay acción que suba el nivel de autonomía.

## Contexto y permisos
- `requireCtx()` (`apps/web/lib/session.ts`): sesión Better Auth + 2FA activo + membresía → `Ctx { workspaceId, userId, role, actor }`.
- Roles `owner · admin · member · client` (docs/08 §3). `client` no tiene acceso a la app (portal en F6).
- Claude por MCP: `actor.type = "agent"` + `scopes` del token. Matriz en `packages/core/src/permissions.ts`.

## Rendimiento
- RSC con datos en el servidor; Hoy resuelve todo en ~15 consultas paralelas.
- Cerebro con carga diferida (`dynamic(..., { ssr: false })`), layout en Web Worker y posiciones guardadas en `graph_layout`.
- Sin librerías de gráficos: SVG propios.

## Seguridad
Ver `docs/SECURITY-CHECKLIST.md` y `docs/08-seguridad.md`.
