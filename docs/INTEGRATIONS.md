# Integraciones

Qué está conectado, qué está listo esperando una credencial y qué se evaluó para Vida (doc 22). El estado en vivo se ve en **Central → Integraciones**. Regla: lo que no está conectado no se muestra como si funcionara.

## Conectadas o listas
| Integración | Para qué | Estado | Qué hace falta |
|---|---|---|---|
| Anthropic (Claude) | Agentes de IA, tutor, síntesis | ⏳ lista | API key en `/ia` con tope mensual |
| Brevo | Emails (invitaciones, resúmenes, presupuestos) | ⏳ lista | `BREVO_API_KEY` |
| GitHub App propia | Repositorios, planes como PR | ⏳ lista | Crear la App con el dominio |
| Google PageSpeed | Lighthouse y Core Web Vitals en SEO | ⏳ lista | API key gratuita |
| WooCommerce | Ventas por mes de Mis negocios | ✅ | Claves de solo lectura por negocio |
| Precios de mercado (data912, CoinGecko, Yahoo) y dólar | Inversiones y Divisas | ✅ | — (fuentes públicas, sin clave) |
| RSS públicos | Inteligencia | ✅ | — |
| Web Push (VAPID) | Avisos en el celular | ✅ | Dominio con HTTPS |
| iCal (salida) | Ver tu agenda en Google/Apple Calendar | ✅ | — |

## Evaluadas para Vida (diciembre 2026)
| Integración | Factible | Costo | Decisión |
|---|---|---|---|
| **Apple Health** | Solo importando el archivo de exportación del iPhone (Salud → perfil → Exportar todos los datos de salud, `export.zip` con `export.xml`). No hay API web. | Gratis | **Próxima:** importador de pasos, sueño y entrenamientos desde el archivo (puede pesar cientos de MB: lectura en streaming). Mientras tanto, importación CSV. |
| Google Fit | Su API dejó de aceptar usuarios nuevos y se retira. | — | Descartada. |
| Health Connect (Android) | Solo desde una app Android en el teléfono. | Desarrollo de app | Descartada por ahora. |
| Strava | API con OAuth; hay que registrar una aplicación (gratis, con límites de uso). | Gratis | Candidata para entrenamientos si usás Strava. |
| Garmin Connect | Programa para desarrolladores con aprobación. | Gratis con aprobación | Solo si usás Garmin. |
| Google Calendar (dos direcciones) | API con OAuth de Google. | Gratis | Candidata (ya estaba en el roadmap). Hoy: salida iCal. |
| Asistentes de voz (Siri / Google) | Atajos de iOS pueden llamar a una URL con token para capturar en la Bandeja. | Gratis | Candidata barata: «Oye Siri, anotá en AGENCYOS…». |
| OCR (Tesseract) | En el servidor, para facturas y garantías escaneadas. | Gratis (~100 MB de imagen) | Candidata. |
| Embeddings para búsqueda semántica | Modelo local o API. | Variable | Pendiente (doc 21). |

**Perfil, oportunidades y equilibrio** (fases 9–11) no usan ninguna integración externa: salen solo de lo que cargás en AGENCYOS. Claude los puede leer por MCP con `ver_vida_inteligente` (alcance `read:life`; lo de salud solo con `read:health`).

Ninguna integración de Vida mueve plata, compra, reserva ni manda mensajes: solo lee o importa lo que vos elegís.
