# Desarrollo

## Requisitos
Node 22+, pnpm 10, PostgreSQL 16+ con las extensiones `unaccent` y `pg_trgm` (vienen en `postgresql-contrib`), Chromium (Playwright) para PDFs y e2e.

## Puesta en marcha
```bash
pnpm install
createdb agencyos && createdb agencyos_test && createdb agencyos_e2e   # usuario/clave agencyos
cp .env.example apps/web/.env.local
pnpm db:migrate
pnpm dev            # web en http://localhost:3000 → /setup crea el dueño y pide activar el 2FA
pnpm dev:worker     # jobs (opcional en desarrollo)
```
En desarrollo conviene `AUTH_HIBP=off` (sin consultas a Have I Been Pwned).

## Estructura
Ver `CLAUDE.md` (reglas y patrones) y `docs/ARCHITECTURE.md`. Para un módulo nuevo: esquema → migración → `service.ts` + tests de integración → `queries.ts` → páginas en `apps/web/app/(app)/<ruta>` + `actions.ts` → integración con Hoy/búsqueda/actividad → MCP → e2e.

## Comandos
| Comando | Qué hace |
|---|---|
| `pnpm typecheck` | TypeScript en todos los paquetes |
| `pnpm lint` | Biome |
| `pnpm test` | Vitest (unit + integración contra `agencyos_test`, que se recrea) |
| `pnpm e2e` | Playwright: build de producción en :3100 contra `agencyos_e2e` (se recrea) |
| `pnpm db:generate` / `pnpm db:migrate` | Migraciones |
| `pnpm admin reset-password <email>` | Restablecer contraseña sin email |
| `pnpm admin import-inicial <archivo.json> [--aplicar]` | Carga inicial de clientes, proyectos, vencimientos y pendientes desde un archivo (ver abajo) |

## Carga inicial (cualquier negocio)
Para no cargar a mano lo que el negocio ya tiene. Los datos van en un archivo JSON, **nunca en el código** (ADR 0020). Sin `--aplicar` solo muestra el plan; con `--aplicar` lo carga en el negocio de la instalación. Es idempotente: si un cliente, proyecto, vencimiento o pendiente ya existe con el mismo nombre, no lo duplica. Si el archivo tiene un error, dice en qué fila y en qué campo.

```json
{
  "clients": [
    {
      "name": "Nombre del cliente",
      "relationship": "external",
      "status": "active",
      "industry": "Rubro (opcional)",
      "city": "Ciudad (opcional)",
      "province": "Provincia (opcional)",
      "website": "https://… (opcional)",
      "notes": "Notas internas (opcional)",
      "projects": [{ "name": "Sitio nuevo", "status": "in_progress", "kind": "website", "goal": "Para qué (opcional)", "nextAction": "Próximo paso (opcional)" }]
    }
  ],
  "personal": [{ "name": "Proyecto personal", "status": "planning", "kind": "personal" }],
  "reminders": [{ "title": "Renovar el dominio", "kind": "domain", "dueDate": "2027-03-01", "notifyDaysBefore": 30 }],
  "inbox": ["Cargar el catálogo de servicios con precios"]
}
```

- `relationship`: `family`, `referral` o `external`. `status` del cliente: `prospect`, `active`, `paused` o `finished`.
- Proyecto: `status` `idea`, `planning`, `in_progress`, `paused` o `done`; `kind` `website`, `store`, `panel`, `seo`, `maintenance`, `personal`, `study` u `other`.
- `reminders.dueDate` en formato AAAA-MM-DD. Lo que falta (montos, fechas) va como texto en `inbox`: queda en la Bandeja para completarlo.
- El archivo de la instalación de Luciano está en `docs/contexto/carga-inicial.json` (no se entrega a otros negocios).

## Notas
- No correr dos `next dev` a la vez en el mismo checkout (se pisan `next-env.d.ts`).
- `@agencyos/core` (índice) es seguro para componentes cliente; nunca importar `@agencyos/db`, `@agencyos/core/events` ni `@agencyos/modules/*` desde `"use client"`.
