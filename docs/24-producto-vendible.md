# 24 · Producto vendible y fácil de entender

**Vigesimocuarta vuelta · 21/12/2026** · rama `claude/peaceful-faraday-j13pjv`

Pedido de Luciano: «Mejorá muchísimo todo, que sea la mejor agencia del mundo. Y que se pueda vender, así que la tienen que entender todos. Revisala completa y mejorala completa.»

Esta vuelta no suma módulos nuevos: hace que lo que ya existe **se pueda vender a otro negocio** y que **cualquier persona lo entienda sin que se lo expliquen**.

---

## 1. Auditoría: qué impedía venderlo

| # | Problema | Dónde | Impacto para un comprador |
|---|---|---|---|
| 1 | **La marca del dueño estaba fija en el código**: nombre, monograma «LR», email y teléfono. | Presupuestos (PDF y enlace público), portal de clientes, invitaciones, mails, páginas legales, login, prompts de los agentes de IA, MCP, plantillas de repositorios, automatizaciones. | El cliente del comprador veía el nombre de otra persona. **Bloqueante.** |
| 2 | **No había bienvenida.** Después de `/setup` se caía en Hoy con más de 40 secciones prendidas. | Primer ingreso. | Nadie sabía por dónde empezar. |
| 3 | **12 secciones no se podían apagar**: Central, Negocio, Informes, ¿Conviene?, Comercios, Mis negocios, Inteligencia, Centro de control, Inversiones, Trading, Divisas y Vida. | Menú. | Una agencia chica veía Trading y Facultad sin poder sacarlos. |
| 4 | **Configuración → Módulos era una lista plana** con nombres técnicos y sin explicación. | `/configuracion/modulos`. | No se entendía qué hacía cada cosa. |
| 5 | **No había ayuda dentro de la app**: solo el mapa de secciones y los atajos de teclado. | Toda la app. | Cada duda era una consulta a quien lo vendió. |
| 6 | **Ejemplos con nombres de negocios reales** en los textos de ayuda de los formularios. | Activos, Central, Negocios, Comercios, Sitios, Clientes. | Datos de un cliente real a la vista de otro. |
| 7 | **No había página para mostrar el producto** ni forma de pedir una demo. | — | No había cómo venderlo sin una reunión. |
| 8 | **Enlace roto** en el mapa de secciones: `/actividad` (la pantalla está en `/configuracion/actividad`). | Mapa y paleta `Ctrl+K`. | Error 404. |
| 9 | **Instalación con datos fijos**: el script de primera configuración tenía un email por defecto, igual que `ACME_EMAIL` y `VAPID_SUBJECT`; el remitente de los mails decía «AGENCYOS» fijo. | `infra/`, `.env.example`, mails. | Los avisos de certificados y los mails salían a nombre de otro. |

---

## 2. Qué se hizo

### 2.1 Marca propia de cada negocio (marca blanca)
- **Configuración → Tu negocio** (antes «Agencia»): nombre del negocio, a qué se dedica, persona de contacto, email, WhatsApp o teléfono, sitio web, ciudad y pie de los presupuestos.
- Todo lo que ve un cliente sale de ahí: **PDF y enlace público del presupuesto**, **portal**, **invitaciones**, **mails** (remitente, encabezado y pie), **recuperar contraseña**, **páginas legales**, **login**, **constancias**, **briefing en PDF**, **informes para clientes**.
- También lo usan los **agentes de IA** (saben cómo se llama el negocio, a qué se dedica y quién es el responsable que aprueba), el **MCP**, las **plantillas de repositorios** y las **automatizaciones** (campos `negocio.nombre`, `negocio.email`, `negocio.telefono`, `negocio.web`).
- **Sin datos de nadie por defecto**: si el negocio todavía no cargó su nombre, se usa «AGENCYOS».
- Código: `packages/modules/src/shared/brand.ts` (`brandFromSettings`, `workspaceBrand`, `installBrand`), `apps/web/components/brand-mark.tsx` (monograma con las iniciales del negocio).
- **Migración 0043** (solo agrega datos): copia el nombre del dueño como persona de contacto en los workspaces existentes y deja prendidas las 12 secciones nuevas como módulos, para que a nadie le desaparezca nada.

### 2.2 Todo se puede apagar, y está agrupado
- **29 módulos** en **6 grupos** con descripciones en criollo: *Trabajo de todos los días*, *Números y decisiones*, *Producción web*, *Conocimiento*, *IA y automatización* y *Personal (solo lo ve el dueño)*.
- Lo apagado **desaparece del menú, de `Ctrl+K`, del mapa y de la ayuda**, y deja de calcularse. **No se borra nada**: al prenderlo vuelve todo.
- En el menú, solo **Hoy** queda siempre (además de Ayuda y Configuración).

### 2.3 Bienvenida guiada (`/bienvenida`)
- Al terminar `/setup`, el dueño llega a una pantalla con **una sola pregunta por bloque**:
  1. los datos del negocio (con los opcionales marcados);
  2. **¿Cómo vas a usar AGENCYOS?**:
     - *Agencia o estudio web* (18 módulos);
     - *Servicios profesionales o freelance* (14);
     - *Quiero ver todo*;
  3. si quiere sumar **lo personal** (inversiones, trading, divisas, vida y facultad).
- Se puede **volver a hacer** cuando quiera, desde Ayuda o desde Configuración → Módulos: solo pisa lo que se cargó.
- Solo la ve el dueño; cualquier otro rol vuelve a Hoy. Queda en la auditoría (`workspace.onboarded`).
- Código: `packages/modules/src/onboarding/service.ts`, `apps/web/app/(app)/bienvenida/`.

### 2.4 Primeros pasos en Hoy
- Una tarjeta con **6 pasos** y una barra de avance:
  1. cargar el negocio;
  2. el primer cliente;
  3. el primer presupuesto;
  4. el primer proyecto;
  5. el primer movimiento de plata;
  6. sumar al equipo.
- **Se tildan solos** con los datos reales (no hay casillas para marcar a mano).
- Los pasos de módulos apagados no aparecen.
- **Ocultar** con Deshacer; se vuelve a mostrar desde Ayuda.
- Desaparece sola cuando está todo hecho.

### 2.5 Ayuda en cada pantalla
- **Botón «?»** en la barra superior (en el celular, *Ayuda* en el menú). Abre una hoja con la ayuda de **la pantalla en la que estás**:
  - para qué sirve;
  - cómo empezar, en pasos;
  - un consejo;
  - qué hay adentro;
  - las guías paso a paso que tienen que ver.
- **`/ayuda`**, la página completa:
  - **buscador** (sin importar tildes ni mayúsculas);
  - **12 guías paso a paso**: cargar un cliente, hacer un presupuesto, armar un proyecto, cobrar, portal del cliente, sumar al equipo, tu marca, ordenar el menú, papelera, copia de tus datos, usarlo en el celular y buscar;
  - **cada sección explicada**: las 31 del menú y 14 pantallas más;
  - **glosario** de 31 términos y **10 preguntas frecuentes**.
- **Respeta los módulos y el rol**: no explica lo que está apagado, y el colaborador solo ve lo suyo.
- **Un test** (`tests/unit/help.test.ts`) falla si se agrega una sección al menú sin ayuda, o si una guía apunta a una pantalla que no existe. Así la ayuda no queda vieja.
- Peso: la hoja se descarga recién al tocar «?»; el buscador va aparte.
- Código: `apps/web/components/help/`, `apps/web/app/(app)/ayuda/`.

### 2.6 Página del producto (`/producto`)
- Página pública para mostrarle AGENCYOS a un posible comprador:
  - qué hace, con un día de ejemplo;
  - 10 funciones explicadas sin jerga;
  - cómo funciona en 3 pasos;
  - seguridad y datos;
  - **«Lo que todavía no hace»**, dicho de frente;
  - preguntas frecuentes.
- Termina con un formulario **«Pedir una demo»**.
- El pedido **cae en la Bandeja** del dueño (origen «la página del producto») y le llega una notificación.
- Protecciones:
  - límite de 5 pedidos por hora por IP;
  - campo trampa contra robots;
  - pide email o teléfono (con uno alcanza).
- **Apagada por defecto**: se publica con `PRODUCT_PAGE=1`. Apagada, devuelve 404 (también el formulario).
- Código: `packages/modules/src/product/demo.ts`, `apps/web/app/producto/`.

### 2.7 Limpieza
- Los textos de ejemplo ya no nombran negocios reales; ahora dicen «Mi tienda», «tunegocio.com.ar» y parecidos.
- Se arregló el enlace roto `/actividad`. La Actividad tiene su ayuda, y sus textos ahora dicen «Datos del negocio actualizados».
- Instalación:
  - `first-setup.sh` **pide `--email`** (sin valor por defecto);
  - `ACME_EMAIL` es obligatorio en `docker-compose.yml`;
  - `VAPID_SUBJECT` sale del email que se pasa;
  - `EMAIL_FROM_NAME` queda vacío: los mails salen con el nombre del negocio.
- El auditor de SEO se identifica como `AGENCYOS-SEO-Auditor/1.0` sin un email personal.
- Lint en cero: también los 3 avisos que venían de la vuelta de Vida.

---

### 2.8 Revisión completa (segunda pasada)
- **Datos del dueño fuera del código.** La carga inicial lee un archivo JSON validado con Zod: `pnpm admin import-inicial <archivo.json>`. Dice en qué fila y en qué campo está el error, es idempotente y sirve para cualquier negocio. El formato está en `docs/DEVELOPMENT.md`. La de Luciano quedó en `docs/contexto/carga-inicial.json`.
- **Distribución limpia.** `infra/scripts/preparar-distribucion.sh <carpeta> <versión>` arma un repositorio nuevo, de un solo commit, con `git archive`. Respeta `.gitattributes`, así que no lleva `docs/`, `tests/`, `CLAUDE.md`, `.claude/`, `.github/` ni el historial. Corta si aparece algo de eso o un texto prohibido (`DIST_NO_INCLUIR`). No sube nada: el repositorio de distribución lo crea el dueño.
- **Palabras que entiende cualquiera**:
  - «embudo de ventas» en lugar de *pipeline*;
  - «versión de prueba» en lugar de *staging*;
  - «tareas automáticas» en lugar de *worker*;
  - «Ventas posibles (según su probabilidad)» en Negocio.

  Los ejemplos de los formularios usan `tunegocio.com.ar`.
- **Celular**: el menú «más» tiene altura máxima y se desplaza; antes «Ayuda» y «Configuración» quedaban fuera de la pantalla.
- **Ayuda**:
  - la búsqueda acepta plural, verbo y género («cobro» → «Por cobrar»; «pagos» → «pago»), sin estirarse a palabras cortas;
  - los pasos con enlace se ven subrayados.
- **Accesibilidad**: los enlaces dentro de un texto siempre van subrayados (axe `link-in-text-block`), y el logo ya no se lee dos veces.
- **Pruebas más firmes**: los botones optimistas esperan la respuesta del servidor (`clickAndWaitForAction`) en lugar de `networkidle`, que después de cargar vuelve al instante.

## 3. Límites, dichos de frente

- **Una instalación por negocio.** El modelo de venta es instalar AGENCYOS en un servidor del cliente (o en uno tuyo, por cliente) y configurarlo. **No hay** alta por cuenta propia, ni cobro automático, ni planes. La base de datos ya separa todo por espacio de trabajo, pero vender a muchos negocios en una sola instalación requiere un panel de altas y facturación que no existe.
- **No hace factura electrónica** (ARCA). Genera constancias «no válidas como factura».
- **Mails**: hace falta una cuenta de Brevo con remitente verificado (`BREVO_API_KEY` y `EMAIL_FROM`). Sin eso, los enlaces de invitación se copian y se mandan por WhatsApp.
- **IA**: cada negocio carga su propia clave de Anthropic, con tope mensual. Sin clave, las secciones de IA no aparecen.
- **Idioma y formatos**: español de Argentina, pesos y dólares, fechas dd/mm/aaaa y hora de Argentina.
- **Pedidos de demo**: van a la Bandeja del primer espacio de la instalación. No le responde nada automático a quien pide: lo contactás vos.
- **Términos y privacidad** usan el nombre del negocio, pero son un texto base. Cada negocio tiene que revisarlos con su abogado antes de usarlos con clientes.
- **Autenticador y passkeys** se siguen llamando «AGENCYOS» en la app del celular (es el nombre del sistema, no de la marca).

---

## 4. Cómo se probó

- **Integración**:
  - `onboarding.test.ts` (9): perfiles, que no pise la configuración, validación, colaborador sin permiso, primeros pasos que se tildan solos y dependen de los módulos, ocultar y mostrar;
  - `product-demo.test.ts` (3): llega a la Bandeja con una notificación por dueño o admin, validación, y la trampa no guarda nada;
  - `quotes.test.ts`: marca del negocio en el presupuesto.
- **Unitarias**:
  - `help.test.ts` (7): cada sección y pantalla tiene ayuda, no hay ayuda de secciones que ya no existen, el prefijo más largo gana, las guías apuntan a pantallas reales y el buscador funciona;
  - `email-html.test.ts`: encabezado con el nombre del negocio.
- **E2E `53-producto`** (celular y escritorio, oscuro y claro, con axe y sin scroll horizontal):
  - bienvenida → Hoy, con los módulos agrupados;
  - ayuda desde el «?» o desde el menú;
  - búsqueda sin resultados;
  - página del producto con validación y pedido que llega a la base.
- Las rutas nuevas entran en la prueba de accesibilidad y en el presupuesto de JavaScript por ruta.
- Resultado de la corrida completa: ver `docs/ESTADO.md` → Calidad.

## 5. Archivos principales

| Qué | Dónde |
|---|---|
| Marca | `packages/modules/src/shared/brand.ts`, `apps/web/lib/brand.ts`, `apps/web/components/brand-mark.tsx` |
| Módulos y grupos | `packages/modules/src/settings/service.ts`, `apps/web/components/shell/nav-config.tsx`, `apps/web/app/(app)/configuracion/modulos/` |
| Bienvenida y primeros pasos | `packages/modules/src/onboarding/service.ts`, `apps/web/app/(app)/bienvenida/`, `apps/web/components/today/first-steps.tsx` |
| Ayuda | `apps/web/components/help/` (`help-content.ts` es el texto), `apps/web/app/(app)/ayuda/` |
| Página del producto | `packages/modules/src/product/demo.ts`, `apps/web/app/producto/` |
| Migración | `packages/db/migrations/0043_producto_vendible.sql` |
| Venta | `docs/VENTA.md` |
