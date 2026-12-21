# AGENCYOS

**El sistema para manejar un negocio de servicios**: clientes, presupuestos, proyectos, cobros y el día a día en un solo lugar, con la marca de cada negocio y con Claude como equipo de trabajo (siempre con aprobación).

- **Para quién**: agencias y estudios web, freelancers y negocios que cobran por proyecto o por abono. Hecho para Argentina (pesos y dólares, CUIT, feriados, dd/mm/aaaa).
- **Se entiende solo**: bienvenida guiada, primeros pasos que se tildan solos, botón **«?»** con la ayuda de cada pantalla y `/ayuda` con guías, glosario y preguntas frecuentes.
- **Marca blanca**: lo que ven los clientes (presupuestos, portal, mails) sale de Configuración → Tu negocio ([ADR 0020](docs/adr/0020-marca-de-cada-negocio.md)).
- **Venderlo**: guía, guion de demo y modelo de precio en [`docs/VENTA.md`](docs/VENTA.md); qué se hizo para que sea vendible en [`docs/24-producto-vendible.md`](docs/24-producto-vendible.md).

## Qué incluye
| Área | Estado |
|---|---|
| Acceso: login + 2FA TOTP obligatorio, sesiones, recuperación | ✅ |
| **Hoy**: foco, ponerse al día, próximos 7 días, dinero, facultad, notas, proyectos | ✅ |
| **Negocio**: KPIs reales con rango y comparación | ✅ |
| Bandeja (captura con `C` / `+`) y procesamiento uno por uno | ✅ |
| Proyectos (8 plantillas, asistente de 5 pasos, etapas, bloqueos, decisiones, entregas, changelog) y tareas (recurrencia, subtareas, checklist, kanban, deslizar en el celular, modo foco) | ✅ |
| CRM: clientes, contactos, interacciones, oportunidades (kanban ponderado), ficha 360° | ✅ |
| Presupuestos: servicios, versiones, descuentos, ARS/USD, plan de cobro, PDF, aceptación → proyecto + cobros | ✅ |
| Finanzas: cuentas, movimientos, suscripciones, por cobrar/pagar, reportes, CSV y Excel | ✅ |
| Notas Markdown con `[[enlaces]]`, plantillas, y Cerebro (grafo WebGL con filtros por tipo, espacio, etiqueta y fecha) | ✅ |
| Etiquetas, comentarios internos, "Conectado con" y vistas guardadas en todas las fichas | ✅ |
| Registro de horas y rentabilidad por hora; etapas del pipeline editables; importar chats de WhatsApp | ✅ |
| Presupuestos con enlace público y aceptación online | ✅ |
| Website Factory (sitios: briefing, estructura, contenidos, revisiones, lanzamiento) | ✅ |
| Biblioteca de archivos (versiones, kit de marca, plantillas, adjuntos en todo) | ✅ |
| Activos técnicos y monitoreo de sitios (uptime, SSL, dominios, WordPress) | ✅ |
| SEO Auditor (rastreador, 55 reglas, comparación, PDF) | ✅ (Lighthouse con API key de Google) |
| Automatizaciones (reglas, plantillas, webhooks firmados) | ✅ |
| Repositorios con GitHub App (salud, planes con aprobación) | ✅ (falta crear la App con el dominio) |
| Agentes internos con IA (Claude), con topes, trazas y aprobaciones | ✅ (ocultos hasta cargar la API key) |
| Colaboradores (con permisos extra) y portal de clientes, varios workspaces | ✅ |
| Revisión semanal, notificaciones push, passkeys | ✅ |
| Abonos mensuales con MRR, importación CSV, fechas en lenguaje natural, compartir desde el celular | ✅ |
| Informe mensual por cliente (PDF), capacidad de las próximas semanas, presupuesto vs. real, encuesta NPS en el portal | ✅ |
| Captura sin conexión y aviso de inicio de sesión desde un dispositivo nuevo | ✅ |
| App instalable (PC, Android, iPhone) que funciona sin conexión y sincroniza sola | ✅ |
| Cerebro inteligente: preguntas sobre notas, PDFs, decisiones y conversaciones | ✅ |
| Centro de control: skills y objetivos con agente supervisado (Claude Code por MCP) | ✅ |
| SaaS para comercios: punto de venta, stock, pedidos, clientes, estadísticas y reportes | ✅ |
| Escalabilidad: índices medidos, paginación, S3, observabilidad, workers horizontales ([SCALING](docs/SCALING.md)) | ✅ |
| Facultad y Calendario (con iCal) | ✅ |
| Servidor MCP con tokens de alcance limitado | ✅ |
| Paleta `Ctrl+K`, búsqueda sin tildes, papelera 30 días, actividad, auditoría, exportación total, PWA | ✅ |
| Marca de cada negocio, 29 módulos que se apagan, bienvenida, primeros pasos, ayuda en cada pantalla y página del producto con pedido de demo | ✅ |
| Central de IA, decisiones (¿Conviene?), informes en PDF, inteligencia de mercado, objetivos y mejora continua | ✅ (la IA necesita la clave de Anthropic) |
| Personal (solo el dueño): inversiones, divisas, vida, facultad y trading de práctica (sin dinero real) | ✅ |

Detalle de lo hecho y lo pendiente: [`docs/ESTADO.md`](docs/ESTADO.md) y [`docs/PENDIENTES-LUCIANO.md`](docs/PENDIENTES-LUCIANO.md).

## Stack
Next.js 16 (App Router, Server Actions) · TypeScript estricto · PostgreSQL 17 + Drizzle · Better Auth · pg-boss · Tailwind 4 + Radix · Sigma.js · Playwright (PDF y e2e) · Vitest · Docker Compose + Caddy.

## Empezar (desarrollo)
Ver [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md). Resumen:
```bash
pnpm install
cp .env.example apps/web/.env.local   # completar DATABASE_URL y AUTH_SECRET
pnpm db:migrate
pnpm dev                               # http://localhost:3000/setup
```

## Documentación
- Producto y spec: `docs/00-LEEME.md` … `docs/16-preguntas-abiertas.md`, `docs/contexto/`.
- Técnica: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/DATABASE.md`](docs/DATABASE.md), [`docs/API.md`](docs/API.md), [`docs/TESTING.md`](docs/TESTING.md), [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md), [`docs/SECURITY-CHECKLIST.md`](docs/SECURITY-CHECKLIST.md), decisiones en [`docs/adr/`](docs/adr/).
- Reglas para Claude: [`CLAUDE.md`](CLAUDE.md). Cambios: [`CHANGELOG.md`](CHANGELOG.md).
