# Estado de implementación

Resumen corto y verificable. El detalle vuelta por vuelta está en `docs/ESTADO.md`; lo que depende de Luciano, en `docs/PENDIENTES-LUCIANO.md`.

Leyenda: ✅ hecho y probado (unit/integración + e2e en celular y escritorio, oscuro y claro) · 🟡 parcial · ⏳ listo, falta una credencial · ⬜ no hecho.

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

## Qué corre solo y qué no
- **Corre en el worker (pg-boss)**, cuando el worker está desplegado: avisos diarios de Vida existentes (hábitos, cumpleaños, papeles), resumen 8:00, outbox, copias de seguridad, precios de mercado, etc. (ver `apps/worker`).
- **No corre solo**: perfil, oportunidades, equilibrio, briefing de Mi día y revisión semanal. Se calculan cuando abrís la pantalla o cuando Claude llama a la herramienta MCP.
- **Hoy no hay ningún servidor desplegado** (falta el VPS; ver `docs/PENDIENTES-LUCIANO.md`). Hasta entonces nada funciona 24/7.

## Resto del sistema
Ver `docs/ESTADO.md` → «Hecho» (núcleo, CRM, presupuestos, finanzas, notas y Cerebro, inversiones, divisas, estrategias, Central, ecosistema 3.0).
