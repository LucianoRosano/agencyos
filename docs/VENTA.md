# Vender AGENCYOS

**Actualizado:** 21/12/2026 (vigesimocuarta vuelta). Guía para mostrarlo, venderlo y entregarlo a un negocio. Los precios **los decidís vos**: acá hay opciones y la cuenta para hacerlas, no números inventados.

---

## 1. En una frase
**AGENCYOS es el sistema para manejar un negocio de servicios: clientes, presupuestos, proyectos, cobros y el día a día, en un solo lugar y con la marca de cada negocio.**

## 2. Para quién es
| Le sirve mucho | Le sirve, con ajustes | Todavía no es para |
|---|---|---|
| Agencias y estudios web de 1 a 15 personas (sitios, tiendas, SEO, mantenimiento). | Diseño, marketing, consultoría, estudios contables y cualquier servicio que se cobre por proyecto o por abono. | Quien necesita factura electrónica integrada. |
| Freelancers que ya se desbordaron con planillas y WhatsApp. | Negocios con local que quieren un sistema de ventas y stock (sección *Comercios*). | Empresas que necesitan otro idioma o moneda que no sea pesos y dólares. |

## 3. El problema que resuelve (lo que el cliente siente)
- **«Tengo todo desparramado»** → clientes, conversaciones, presupuestos, tareas, plata y archivos en un solo lugar, con buscador (`Ctrl+K`).
- **«Hacer un presupuesto me lleva una tarde»** → catálogo de servicios, PDF con su marca y un **enlace que el cliente acepta online**. Al aceptar se crean solos el proyecto, los cobros y la venta ganada.
- **«No sé cuánto me deben ni cuánto gano por cliente»** → por cobrar con pagos parciales, rentabilidad por cliente y **tarifa real por hora**.
- **«Los clientes me preguntan todo el tiempo cómo va»** → **portal del cliente**: ve sus proyectos, aprueba entregas, descarga archivos y acepta presupuestos.
- **«Se me vence el dominio y me entero tarde»** → aviso antes de cada vencimiento de dominios, hosting y certificados.
- **«Cada mañana no sé por dónde empezar»** → **Hoy**: lo urgente, lo que vence y lo que está frenado, en una pantalla.

## 4. Por qué este y no otro
- **Hecho para Argentina**: pesos y dólares sin mezclarlos, montos como «45.000», fechas dd/mm/aaaa, CUIT, feriados, hora de Argentina, cotizaciones del dólar.
- **Con la marca del negocio**: el cliente final ve el nombre, los datos y las iniciales del negocio, no los de AGENCYOS.
- **Los datos son del negocio**: su servidor, exportación completa cuando quiera (JSON y Markdown) y copias cifradas automáticas.
- **Seguro**: verificación en dos pasos obligatoria para el equipo, passkeys, auditoría de todo lo sensible y papelera de 30 días con Deshacer.
- **IA con permiso**: los agentes trabajan con los datos reales y **nunca hacen algo importante sin aprobación** (borrar, mover plata, escribirle a un cliente).
- **Se entiende solo**: bienvenida guiada, primeros pasos que se tildan solos, botón **«?»** con la ayuda de cada pantalla, guías y glosario.
- **Celular primero**: se instala como app en PC, Mac, Android e iPhone. Si no hay señal, guarda lo que capturás y lo sube cuando vuelve.

## 5. Demo de 15 minutos (guion)
Usá **una instalación aparte para demos** con datos inventados que cargás vos. La app no trae datos de ejemplo a propósito, para que nunca se mezclen con los reales.

| Min | Qué mostrar | Qué decir |
|---|---|---|
| 0–1 | **Hoy** | «Esto es lo primero que ves a la mañana. No tenés que acordarte de nada.» |
| 1–3 | **Cargar un cliente** con su contacto y una conversación | «Todo lo que hablaste con él queda acá, también lo de WhatsApp.» |
| 3–7 | **Presupuesto** desde el catálogo → PDF → enlace → aceptarlo desde el celular | Es el momento fuerte: «el cliente acepta desde el celular y se te arma el proyecto con los cobros». |
| 7–9 | **El proyecto** que se creó solo: etapas, tareas, siguiente acción | «Nunca queda un proyecto sin saber qué sigue.» |
| 9–11 | **Portal del cliente** | «Tu cliente ve cómo va y aprueba entregas sin escribirte.» |
| 11–13 | **Negocio**: ventas, cobros, rentabilidad por cliente | «Sabés cuánto ganás de verdad con cada uno.» |
| 13–14 | **«?»** y **Ayuda** | «Si te perdés, el signo de pregunta te explica la pantalla en la que estás.» |
| 14–15 | Preguntas | Decí los límites de la sección 8 antes de que pregunten. |

## 6. Cómo se entrega a un cliente nuevo
1. **Una copia limpia, sin tus datos**: nunca clones tu repositorio en el servidor de otro negocio. Ahí están tus documentos, los datos de tus clientes y todo el historial. Prepará la distribución:

   ```bash
   infra/scripts/preparar-distribucion.sh ../agencyos-distribucion v1.0.0
   ```

   Sale del último commit, sin `docs/`, `tests/`, `CLAUDE.md`, la configuración de GitHub ni el historial: un repositorio nuevo con un solo commit y la etiqueta de la versión. Con `DIST_NO_INCLUIR="texto1|texto2"` corta si encuentra esos textos, por ejemplo tu email o el nombre de un cliente. Subilo a un repositorio **privado** de distribución, que creás vos, y clonalo desde ahí en el servidor del cliente. Para actualizar, repetí con la versión nueva y desplegá esa etiqueta.
2. **Servidor y dominio**: un VPS con Ubuntu 24.04 y un subdominio (por ejemplo `panel.sunegocio.com.ar`), a nombre del cliente o tuyo. Decidí quién paga y quién es dueño, y ponelo por escrito.
3. **Preparar el servidor**: `infra/scripts/harden-vps.sh` y después:

   ```bash
   infra/scripts/first-setup.sh panel.sunegocio.com.ar --email responsable@sunegocio.com.ar
   ```

   Guardá los secretos que imprime en el gestor de contraseñas **del cliente**.
4. **Desplegar** siguiendo `docs/DEPLOYMENT.md`.
5. **Crear la cuenta del dueño** en `/setup` con el `SETUP_TOKEN` y activar la verificación en dos pasos. Los 10 códigos de respaldo los guarda el cliente.
6. **Bienvenida** (`/bienvenida`): datos del negocio, cómo lo va a usar y si suma lo personal.
7. **Carga inicial (opcional)**: si el cliente te pasa sus clientes, proyectos y vencimientos, armá el archivo con el formato de `docs/DEVELOPMENT.md` («Carga inicial») y corré `pnpm admin import-inicial <archivo.json>`. Primero muestra el plan; con `--aplicar` lo carga, sin duplicar.
8. **Traer sus datos**: Configuración → Datos → importar clientes y movimientos desde CSV (acepta formatos de banco y montos argentinos).
9. **Sumar al equipo**: Configuración → Usuarios. Los colaboradores solo ven sus proyectos.
10. **Mails**: cuenta de Brevo con remitente verificado (`BREVO_API_KEY` y `EMAIL_FROM`). Sin eso, las invitaciones se copian y se mandan por WhatsApp.
11. **IA (opcional)**: la clave de Anthropic **del cliente**, con tope mensual, en IA → Configuración.
12. **Copias de seguridad**: rclone con el almacenamiento del cliente y la prueba de restauración (`docs/DEPLOYMENT.md`).
13. **Capacitación de 30 minutos**: los Primeros pasos de Hoy, el «?» y una vuelta por `/ayuda`.

## 7. Modelo de precio (para que decidas vos)
Cada cliente tiene su propia instalación, así que **cada cliente tiene un costo mensual real**. Por eso conviene cobrar un abono y no solo una venta única.

| Opción | Cómo es | A favor | En contra |
|---|---|---|---|
| **A. Instalación + abono mensual** (recomendada) | Un pago inicial (instalación, marca, importación de datos y capacitación) y un abono que cubre servidor, copias, actualizaciones y soporte. | Cubre los costos que se repiten y te da ingreso recurrente. | Hay que sostener el soporte. |
| **B. Licencia anual** en el servidor del cliente | El cliente paga su servidor; vos cobrás un año de licencia, actualizaciones y soporte. | Menos costos fijos para vos. | El cliente tiene que saber administrar un servidor (o pagarte por eso). |
| **C. Por usuario** | Precio por persona del equipo. | Escala con el tamaño del cliente. | Hoy no hay cobro automático: lo tendrías que facturar a mano. |

**La cuenta para poner el precio** (completala con los valores vigentes):
- Costo mensual por cliente = VPS + dominio ÷ 12 + almacenamiento de copias + (horas de soporte por mes × tu valor hora).
- La IA no es tu costo si el cliente usa su propia clave de Anthropic.
- El abono tiene que cubrir ese costo con margen para actualizaciones y tu tiempo.
- La instalación se calcula aparte: horas de instalación, importación y capacitación × tu valor hora.

## 8. Lo que hay que decir de frente
- **No hace factura electrónica** (ARCA): genera constancias «no válidas como factura». Se sigue facturando con lo que usen hoy.
- **Mails** con un servicio de envío (Brevo); sin eso, los enlaces se mandan por WhatsApp.
- **IA** con la clave de Anthropic del cliente; sin clave, esas secciones no aparecen.
- **Solo en español de Argentina**, con pesos y dólares.
- **Trading** es práctica y análisis: **no opera con dinero real** ni se conecta a brokers.
- **Los procesos automáticos** (avisos, abonos, copias) corren en el servidor, y necesitan que esté instalado el *worker*.
- **Términos y privacidad** son un texto base con el nombre del negocio: que los revise su abogado.

## 9. Qué falta para venderlo a escala
- **Alta propia y cobro automático** (SaaS con varios negocios en una sola instalación): hoy es una instalación por cliente.
- **Factura electrónica** con ARCA.
- **Panel para administrar muchas instalaciones**: actualizar todas juntas y ver su estado. Hoy cada una se actualiza con una distribución nueva y `deploy.sh`.
- **Términos y privacidad** revisados por un abogado.
- **Otros idiomas y monedas.**

## 10. Material de venta que ya existe
- **Página del producto** `/producto` (se publica con `PRODUCT_PAGE=1`). Explica qué hace, cómo funciona y qué no hace todavía, y termina con un formulario **«Pedir una demo»**. Los pedidos caen en tu Bandeja.
- **Capturas** de cada pantalla en celular y escritorio, oscuro y claro: `docs/capturas/`.
- **Ayuda** dentro de la app: `/ayuda` (guías, glosario y preguntas frecuentes).
- **Qué se hizo y por qué**: `docs/24-producto-vendible.md`.
