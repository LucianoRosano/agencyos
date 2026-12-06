# Changelog

Formato: [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) · versiones [SemVer](https://semver.org/lang/es/).

## [Sin publicar] — 1.0.0-rc.1
### Agregado
- Fundaciones: monorepo, esquema completo de datos con migraciones, núcleo (dinero, fechas ART, CUIT, permisos, outbox), design system "Centro de mando" oscuro/claro.
- Acceso con Better Auth: configuración inicial, login, 2FA TOTP obligatorio con códigos de respaldo, sesiones, cambio y recuperación de contraseña.
- Shell: barra lateral, barra superior con selector de espacio, navegación inferior del celular con captura, paleta `Ctrl+K` con búsqueda tolerante a tildes y errores, atajos de teclado, PWA instalable.
- Hoy (foco, ponerse al día con acciones inline, próximos 7 días, dinero, facultad, notas, proyectos; bloques personalizables) y Negocio (KPIs reales).
- Bandeja con procesamiento uno por uno; proyectos con 8 plantillas y asistente; tareas con recurrencia, subtareas, checklist, kanban y gestos; modo foco.
- CRM, presupuestos con PDF y versiones, facultad, calendario con iCal.
- Servidor MCP con tokens de alcance limitado; aprobaciones; notificaciones; actividad y auditoría; exportación total; papelera.
- Worker con pg-boss: outbox, vencimientos diarios, resumen 8:00, purga.
- Segunda vuelta (F2–F6):
  - Colaboración: etiquetas, comentarios internos, "Conectado con" y vistas guardadas.
  - Presupuestos con enlace público, PDF y aceptación online (ADR 0010).
  - Revisión semanal guiada; notificaciones push con preferencias por evento; passkeys.
  - Website Factory; Biblioteca de archivos con versiones, kit de marca, plantillas y adjuntos.
  - Activos técnicos y monitoreo de sitios; SEO Auditor; Centro de automatizaciones y webhooks; Repositorios con GitHub App.
  - Registro de horas y rentabilidad por hora; etapas editables del pipeline; servicios de interés; importación de chats de WhatsApp; plantillas de notas.
  - Agentes internos con IA (ocultos hasta configurar la API key), con topes, trazas y aprobaciones.
  - Exportación a Excel en Finanzas; filtro por etiqueta en el Cerebro; términos y privacidad públicos.
- Tercera vuelta (mejoras y escalabilidad):
  - Abonos mensuales con cobro automático, horas incluidas y MRR; importación CSV de clientes y movimientos con vista previa.
  - Fechas en lenguaje natural, compartir desde el celular (Share Target), contador en el ícono de la app, plantilla de recordatorio de cobro vencido.
  - Informe mensual por cliente en PDF, carga de la semana en Tareas, herramientas MCP `listar_abonos` y fechas escritas en `crear_tarea`, probabilidad manual del pipeline guardada (migración 0007).
  - Vista previa de PDF, mover carpetas, etiquetas y filtro en Movimientos, informe PDF de Finanzas, Cerebro 3D.
  - Capturas en el feedback del portal, permisos extra por colaborador, varios workspaces, seguridad del enlace por email e invitaciones.
  - Índices y paginación por cursor, rate limiting en PostgreSQL, almacenamiento S3, observabilidad (OpenTelemetry, logs JSON, health y métricas), workers escalables (ADR 0012, docs/SCALING.md).
  - Esqueletos y errores por sección, navegación y respuestas instantáneas, atajos completos, JS inicial < ~170 KB por pantalla, accesibilidad en todas las rutas.
- Cuarta vuelta:
  - Capacidad de las próximas 6 semanas en Negocio (tareas estimadas + horas de abonos) y presupuesto vs. real por proyecto con tarifa real y aviso.
  - Encuesta de satisfacción (NPS) en el portal al terminar un proyecto, con resultado en la ficha del cliente y KPI en Negocio (migración 0009).
  - Aviso de inicio de sesión desde un dispositivo nuevo (migración 0008) y detalle en las notificaciones.
  - Captura sin conexión con subida automática; Resumen de Finanzas filtrable por etiqueta; botón para volver a la probabilidad de la etapa; página propia al pasar el límite de descargas del portal.
  - Ajuste de abonos por inflación con vista previa y Deshacer; plantilla «presupuesto sin respuesta → seguimiento»; herramienta MCP `ver_capacidad`.
  - Ficha de sitio con pestañas cargadas aparte (JS < 170 KB) y correcciones de accesibilidad.
- Quinta vuelta:
  - App instalable y modo sin conexión con copia en el dispositivo, cola de cambios idempotente y conflictos sin pisar nada (ADR 0013, migración 0010).
  - Cerebro inteligente: índice de notas, documentos (PDF, Word, texto), decisiones y conversaciones; Preguntar con fuentes, Relacionado y MCP `preguntar_cerebro` (ADR 0014, migración 0011).
  - Centro de control: skills (plantillas y exportación para Claude Code) y objetivos con agente supervisado por MCP (ADR 0015, migración 0012).
  - SaaS para comercios: punto de venta, ventas, pedidos, productos y stock, clientes, estadísticas, reporte semanal, usuarios por rol y panel de la agencia (ADR 0016, migración 0013).
- Sexta vuelta: estética clásica y cálida (Inter + Source Serif 4, marfil/tinta/terracota, tema claro por defecto, sin neón ni degradados; ADR 0017, migración 0014).
- Séptima vuelta: papelería clásica para presupuestos e informes (Inter + Source Serif 4, membrete con sello), comprobante de venta y remito en PDF para los comercios (con o sin precios) y Cerebro con estética de atlas que sigue el tema claro/oscuro.
- Octava vuelta: comercios con ticket térmico, cierre de caja, importar/exportar productos, aumento de precios por porcentaje y fiado; cotización del dólar automática; vencimientos periódicos y fiscales (migraciones 0015–0017).
- Novena vuelta: interfaz fluida y cómoda — sistema de movimiento en CSS (hojas con arrastre para cerrar, menús, barra de progreso, cascada, levante de tarjetas, completar tareas), descanso visual y cambio de tema con fundido (ADR 0018).
- Décima vuelta: avisos completos — motor único con horario de descanso y prioridades, centro con posponer/archivar/teclado, avisos en vivo, push con botones, nuevos disparadores y resúmenes del día, cierre y semanal (ADR 0019, migración 0018).
- Undécima vuelta: documentos en el Cerebro (subir PDF, Word o texto; ficha de lectura con resumen, datos detectados y búsqueda; MCP `leer_documento`), salud de clientes con motivos y acción sugerida (MCP `salud_clientes`), respuestas rápidas para WhatsApp y email con variables (MCP `redactar_respuesta`), metas del mes con ritmo en días hábiles y feriados nacionales (MCP `metas_del_mes`), firma dibujada del presupuesto con constancia de aceptación y huella SHA-256 en el PDF, formularios que conservan lo escrito ante un error (migraciones 0019–0022).
- Duodécima vuelta (inversiones personales, solo para el dueño): activos de 10 tipos (cripto, CEDEAR, acciones, ETF, bonos, FCI, plazo fijo, efectivo), registro de operaciones con vista previa y CSV, costo promedio, resultado realizado y sin realizar, TIR, totales en dólares con MEP, precios automáticos gratis (CoinGecko y data912), plan por activo (tesis, objetivo, revisión, fecha), avisos, lista de seguimiento, aportes periódicos, reparto contra objetivo con cuentas para rebalancear e informe anual para el contador. Migración 0023.
- Decimotercera vuelta: **¿Conviene?** (venta o producto, compra o inversión del negocio, contado o cuotas y negocio nuevo, con veredicto, pros y contras, revisión y PDF; migración 0024), **informes para imprimir** en PDF de ventas, compras, presupuestos, inversiones, clientes, proyectos, tareas, agenda semanal, tiempo, repositorios, objetivos, decisiones, notas y facultad, **avisos diarios de todo** (vencidas, cobros y pagos, proyectos atrasados o frenados, clientes en riesgo, metas, presupuestos por vencer) y **orientación** (Mapa de AGENCYOS, «Seguir donde estabas», búsqueda de secciones por su contenido). Lint en cero.
- Decimoquinta vuelta: **Vida** (`/vida`, solo el dueño): hábitos con racha, cantidad, rutinas por momento, pausa y mapa de 12 semanas; metas con número o pasos y ritmo; personas con cumpleaños y cada cuánto hablar; papeles personales que vencen (privados para el equipo); presupuesto mensual por categoría con proyección; rueda de la vida mensual; bloque en Hoy, cumpleaños en el Calendario, informe PDF «Mi vida», avisos (cumpleaños, llamados, hábitos 20:30, metas, presupuesto 80/100 %), MCP `ver_vida` y `registrar_habito` (alcances `read:life`/`write:life`), migración 0025. Arreglo: el aviso de «guardado» de los formularios ya no se pierde si la pantalla cambia al guardar.
- Decimosexta vuelta: **Divisas** (`/divisas`): los 7 dólares (oficial, MEP, CCL, blue, cripto, tarjeta, mayorista) con brecha, variaciones e historia desde 2017; euro, real y 29 monedas del mundo; qué está pasando (inflación, nivel real, tasa, riesgo país, temporada), qué conviene según tu situación, dónde comprar, pesos o dólares este mes, cómo te afecta con tus números y simulación ±10/20 %; 28 productos, servicios y sectores afectados si sube o baja; calculadora; alertas personales y aviso de movimiento grande; bloque en Hoy, informe PDF, MCP `ver_dolar` y `convertir_moneda`, migración 0026. Arreglo: las alertas leen números en formato argentino.
- Decimoséptima vuelta: **Inversiones a fondo e indicador de acciones**: pestaña **Mercado** con termómetro de miedo y codicia (Argentina, EE. UU. y cripto), referencias, Argentina contra EE. UU., mapas de calor de sectores y del panel líder; **indicador de acciones** de 0 a 100 (tendencia, impulso, fuerza relativa, RSI, distancia al máximo) con filtros, orden y ficha que explica el puntaje; pestaña **Análisis** (rendimiento ponderado por tiempo contra S&P 500, panel, Bitcoin y oro; inflación y dólar; riesgo, concentración, exposición, salud, correlación, dividendos cobrados y estimados, mes a mes); **Simulador** Monte Carlo con chance de llegar a la meta; aviso de cambio de tendencia; historia automática de tus activos; informe PDF «Mercado y tu cartera»; MCP `ver_mercado` y `analizar_cartera`; migración 0027. Fuentes gratuitas: data912, Yahoo Finance, CoinGecko y alternative.me.
- Decimoctava vuelta: **Laboratorio de estrategias** (al estilo StrategyQuant, más simple): búsqueda automática con algoritmo genético sobre el 70 % viejo de la historia; 8 clásicas documentadas; armado sin código con frases; veredicto de confianza 0–100 con siete pruebas sobre datos no vistos (contra comprar y mantener, vecinos, walk-forward, Monte Carlo, contra entradas al azar con corrección por pruebas múltiples, costos dobles, otros activos), calibrado contra caminatas al azar; código para TradingView y Python; guardar, seguir y señales diarias con aviso; MCP `ver_estrategias` y `probar_estrategia`; migración 0028.
- Decimocuarta vuelta: **Estudiar un activo** (`/inversiones/estudiar`): cripto, CEDEARs, acciones, ETFs y bonos, los tengas o no — tendencia, variaciones, gráfico con medias de 50 y 200 días, qué está pasando, por qué se mueve (mercado, dólar CCL/MEP), días de movimiento fuerte con sus noticias, números explicados, a favor y en contra, precios para mirar, qué conviene según tu plan, noticias y glosario; PDF, «Seguir este activo», aviso de movimiento fuerte que abre el estudio y MCP `estudiar_activo`.
