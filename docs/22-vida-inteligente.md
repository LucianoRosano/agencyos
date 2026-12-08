# 22 · Vida inteligente (Personal Life Intelligence): auditoría, diagnóstico y plan

**Fecha:** 08/12/2026 · Pedido: «MASTER EXPANSION PROMPT — PERSONAL LIFE INTELLIGENCE». Continúa `docs/20` y `docs/21`.
Regla: **mejorar lo que ya hay, no reemplazarlo**. Nada se marca como hecho sin servicio, persistencia, validación, permisos, pruebas y documentación. Lo que necesita una credencial se muestra como pendiente o no se muestra.

## 1. Auditoría (verificada en el código)

### 1.1 Lo que ya existe y funciona (se conserva y se conecta)
| Pedido | Ya existe | Dónde |
|---|---|---|
| Hábitos con racha, rutinas por momento del día | ✅ | `life/habit`, `/vida/habitos` |
| Objetivos personales con número o pasos, ritmo y revisión | ✅ | `life_goal`, `/vida/metas` |
| Personas importantes (cumpleaños, cada cuánto hablar) | ✅ | `person`, `/vida/personas` |
| Papeles personales que vencen (DNI, seguro, VTV…) | ✅ | `reminder` (kind personales), `/vida/papeles` |
| Rueda de la vida mensual (autopercepción 1–10) | ✅ | `life_check` |
| Presupuesto mensual por categoría con avisos 80/100 % | ✅ | `budget`, `/vida/presupuesto` |
| Ingresos, gastos, cuentas, suscripciones, por pagar | ✅ | `finance` (libros por espacio: Personal ≠ Agencia) |
| Inversiones, vivir de rentas, divisas, ¿Conviene? (compras, cuotas) | ✅ | `invest`, `fx`, `decide` |
| Tareas con espacios (Agencia, Personal, Facultad), posponer, foco con temporizador, horas | ✅ | `tasks`, `focus_session`, `time_entry` |
| Calendario que junta tareas, evaluaciones, cobros, papeles y cumpleaños + iCal | ✅ | `calendar` (solo lectura de otras fuentes) |
| Facultad: materias con horario, evaluaciones con nota objetivo y nota | ✅ | `course`, `assessment`, `/facultad` |
| Notas, Cerebro, documentos (PDF/Word), Biblioteca con adjuntos | ✅ | `notes`, `brain`, `library` |
| Revisión semanal (de trabajo) | ✅ | `weekly_review`, `/revision-semanal` |
| Avisos con horario de descanso y sin repetidos | ✅ | `notifications` |
| Central: departamento «Personal OS» y «Academic Intelligence» con agentes (motores y de IA) | ✅ | `agency/registry.ts` |
| Memoria con alcance «personal» que no ven los administradores | ✅ | `agency_memory` |
| Copias cifradas, exportación total, papelera 30 días, auditoría | ✅ | `backups`, `export`, `trash`, `audit_log` |

### 1.2 Parcial
- **Agenda:** el calendario **no tiene compromisos propios con hora** (turno médico, cena, clase particular). Sin eso no se pueden detectar choques ni calcular disponibilidad.
- **Planificación diaria/semanal personal:** «Hoy» elige 3 focos de trabajo; no hay plan del día con bloques, intención, cierre del día ni plan semanal personal.
- **Postergadas:** se guarda `snoozed_from` pero no cuántas veces se pospuso una tarea.
- **Decisiones:** `decision_eval` (¿Conviene?) cubre decisiones de plata con revisión; las de proyecto, `decision`. No hay decisiones personales no monetarias con expectativa y resultado.
- **Facultad:** sin unidades, materiales, ejercicios, repaso, simulacros ni registro de errores.
- **Finanzas personales:** sin objetivos de ahorro, patrimonio total, «¿me lo puedo permitir?» ni gastos inusuales.

### 1.3 No existe
Diario personal, reflexión guiada, habilidades y planes de aprendizaje, tarjetas con repaso espaciado, salud (actividad, sueño, entrenamientos, turnos), hogar (inventario, garantías, reparaciones, mantenimiento), proyectos DIY y de electrónica, viajes y experiencias, perfil personal (gemelo digital), escáner de oportunidades de vida, indicador de equilibrio, informe diario y revisión semanal de la vida.

### 1.4 Duplicaciones a evitar
- **Metas:** Vida ya tiene metas; los objetivos de la Central (doc 21) son de negocio. No se crea otro sistema de metas: se suman vínculos (habilidad ↔ meta, ahorro ↔ meta).
- **Presupuesto y gastos:** se usan los libros y movimientos existentes del espacio Personal; no se crea otra contabilidad.
- **Recordatorios:** los mantenimientos del hogar y los papeles usan `reminder` (recurrente) cuando alcanza.
- **Archivos y fotos:** Biblioteca y adjuntos existentes (`file_attachment`).
- **IA:** el «Tutor» y los agentes personales ya existen y piden la API key; no se crean agentes nuevos que no hagan nada.

### 1.5 Limitaciones técnicas
1. **Sin IA cargada**, explicar conceptos, corregir respuestas abiertas y generar ejercicios no se pueden hacer bien: se ofrecen solo si hay clave, con tope de gasto. Todo lo demás (repaso espaciado, simulacros con tus preguntas, detección de errores repetidos, planificación, escáner) funciona sin IA y sin costo.
2. **Apple Health no tiene API web**: solo se puede importar el archivo de exportación del iPhone. Google Fit cerró su API; Health Connect solo funciona dentro de Android. Strava y Garmin piden registrar una aplicación (ver `docs/INTEGRATIONS.md`).
3. **Un solo usuario dueño**: el «calendario familiar compartido» necesita invitar a otra persona con un rol nuevo; queda pendiente.
4. El servidor aún no está desplegado: los trabajos programados existen en el worker pero **no corren 24/7 hasta que esté el VPS**.

## 2. Arquitectura de la expansión

- **Dónde:** todo vive en **Vida** (`/vida`), el departamento personal que ya existe, con más pestañas; **Facultad** (`/facultad`) se amplía. La Central ve el departamento «Personal OS» con sus motores nuevos.
- **Datos:** tablas nuevas en `packages/db/src/schema/life.ts` y `health.ts`, migraciones aditivas (sin borrar nada).
- **Motores puros en `core`** (TypeScript, sin costo, probados): planificación del día y la semana (choques, huecos, carga, prioridades), patrones del diario, repaso espaciado (SM-2), «¿me lo puedo permitir?», simulador de ahorro, gastos inusuales, equilibrio, escáner.
- **Servicios** en `packages/modules/src/life/*` con la regla de siempre: `assertCan` → Zod → transacción → `recordEvent`.

### 2.1 Permisos y separación (obligatorio)
| Recurso | Quién | MCP |
|---|---|---|
| `life` (agenda, plan, diario, aprendizaje, hogar, experiencias, perfil, plata personal) | Solo el dueño (un admin de la agencia no lo ve) | `read:life` / `write:life`, fuera de `read:all` |
| `health` (salud) **nuevo** | Solo el dueño | `read:health`, fuera de `read:all` y de `read:life`; nunca en los alcances por defecto |
| Datos de la agencia | Según rol | Como hasta ahora |

- **Cifrado en reposo** del texto del diario y de las notas de salud (AES-256-GCM con `APP_ENCRYPTION_KEY`, como las claves de integraciones). Consecuencia: ese texto no entra al buscador.
- **Registro de accesos**: lecturas de salud y diario por MCP, exportaciones y borrados quedan en auditoría.
- **Módulos desactivables** (Vida → Privacidad): un módulo apagado no aparece, no avisa, no entra en el informe, el escáner ni el equilibrio.
- **Exportar** todo lo personal (JSON) y **borrar por módulo** (papelera de 30 días + purga). Retención opcional del diario.
- Todo lo externo (documentos, páginas, importaciones) se trata como dato, nunca como instrucción.

## 3. Plan por fases

| Fase | Qué | Decisión |
|---|---|---|
| 1 | Auditoría y arquitectura | Este documento + `docs/INTEGRATIONS.md`. |
| 2 | **Life OS** | Compromisos con hora; **Mi día** (prioridades, bloques, choques, huecos, carga, cierre del día); **Semana** (carga por día, sobrecarga, descanso protegido, redistribuir); contador de postergadas; preferencias que se ajustan con lo que aceptás o descartás. |
| 3 | Desarrollo | **Diario** (ánimo, energía, ideas, cifrado), **reflexión guiada**, **decisiones personales** con expectativa, revisión y resultado; **patrones** solo con datos suficientes y diciendo cuántos. |
| 4 | Aprender + Facultad | Habilidades con nivel, planes y recursos; unidades por materia; **tarjetas y ejercicios con repaso espaciado**; **simulacros** con tus preguntas; **errores repetidos**; qué repasar; **proyecto práctico** como tarea en un proyecto real. Tutor con IA solo con clave. |
| 5 | Plata personal | Objetivos de ahorro, **patrimonio** (cuentas + inversiones + bienes), **¿me lo puedo permitir?**, simulador de ahorro a 24 meses, gastos inusuales, lista de compras planificadas con alternativas. |
| 6 | Salud | Actividad, entrenamientos, sueño, alimentación e hidratación, turnos y controles, tendencias y relación con tu rendimiento. **Sin diagnósticos**: separa dato, tendencia y recomendación general. Importar CSV. |
| 7 | Hogar | Inventario con garantías y facturas, reparaciones, mantenimientos recurrentes, **proyectos DIY y de electrónica** con componentes, herramientas, presupuesto, bitácora de problemas y soluciones y fotos. |
| 8 | Experiencias | Lugares y actividades que querés hacer, viajes con presupuesto e itinerario, recuerdos; recomendaciones según tu tiempo libre, presupuesto y lo que te gustó. |
| 9 | Perfil (gemelo digital) | Datos con fuente, fecha, confianza, categoría, dominio y estado (sugerido / validado / rechazado). Lo derivado llega como **sugerido**; nada se da por cierto sin tu validación. |
| 10 | Escáner de oportunidades | Reglas sobre datos reales con motivo, beneficio, esfuerzo, costo, prioridad, horizonte, confianza y próxima acción. Incluye **descansar** y **soltar** objetivos, no solo hacer más. |
| 11 | Equilibrio | Dimensiones independientes, **sin dato = sin puntaje**, ponderación y dimensiones configurables, evolución mensual, qué la sostiene. |
| 12 | Integración | Informe diario y revisión semanal de la vida, Central (motores personales), MCP con alcances, avisos configurables, trabajos del worker con frecuencia, límites, registro y pausa. |

### Estado de las fases (08/12/2026)
| Fase | Estado | Dónde |
|---|---|---|
| 1 | ✅ | Este documento, `docs/INTEGRATIONS.md` |
| 2 | ✅ | `/vida/dia`, `/vida/semana`, `/vida/agenda`, `/vida/ajustes` |
| 3 | ✅ | `/vida/diario`, `/vida/decisiones` |
| 4 | ✅ | `/vida/aprender`, Facultad |
| 5 | ✅ | `/vida/plata` |
| 6 | ✅ | `/vida/salud` (permiso propio `health`) |
| 7 | ✅ | `/vida/hogar` |
| 8 | ✅ | `/vida/experiencias` |
| 9 | ✅ | `/vida/perfil` |
| 10 | ✅ | `/vida/oportunidades` (y Resumen) |
| 11 | ✅ | `/vida/equilibrio` (y Resumen) |
| 12 | 🟡 | ✅ «Fuera del trabajo» en Mi día, ✅ «Tu semana, con tus datos» en Semana, ✅ Central (Life Advisor, Home Manager, Experiences Planner), ✅ MCP `ver_vida_inteligente`, ✅ Privacidad (módulos y exportar). ⬜ Avisos configurables por motor y trabajos del worker: **no se hicieron a propósito**; todo se calcula al mirar y no hay nada corriendo en segundo plano. Los avisos diarios que ya existían (hábitos, cumpleaños, papeles) siguen igual; turnos de salud y mantenimiento del hogar todavía no avisan solos (se ven en Mi día y en su pantalla). |

Seguimiento vivo: `docs/ESTADO.md`, `docs/IMPLEMENTATION_STATUS.md` y `docs/PENDIENTES-LUCIANO.md`.
