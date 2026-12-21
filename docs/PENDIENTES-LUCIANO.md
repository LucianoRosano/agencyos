# Pendientes de Luciano

**Actualizado:** 21/12/2026. Dos listas: lo que tenés que hacer vos (cuentas, compras, datos) y lo que falta del programa para una próxima pasada.

## A. Lo que tenés que hacer vos

### Ahora mismo
0. **Revisar y fusionar la rama** `claude/peaceful-faraday-j13pjv` (ya está subida a GitHub). Si querés, en otra sesión te abro el PR hacia `main`.

### Para publicar (en este orden)
1. **Comprar el VPS** Hostinger KVM 2 (São Paulo, Ubuntu 24.04) — o KVM 1 si preferís menos pago adelantado — y **un dominio**. Todo lo demás ya está preparado: seguí `docs/DEPLOYMENT.md` paso a paso.
2. **Cargar los secrets en GitHub** (Settings → Secrets and variables → Actions): `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY` (el detalle está en `docs/DEPLOYMENT.md`). Con eso, cada push a `main` despliega solo a staging.
3. **Preparar el servidor** con `infra/scripts/first-setup.sh <tu-dominio> --email <tu email>`. El email ahora es obligatorio: le llegan los avisos de los certificados. **Guardá en Bitwarden** los secretos que genera (`AUTH_SECRET`, `APP_ENCRYPTION_KEY`, contraseñas de la base) y la contraseña de cifrado de los backups.
4. Abrir `https://staging.<tu-dominio>/setup` con el `SETUP_TOKEN`, crear tu cuenta y **activar el 2FA** (guardá los 10 códigos de respaldo en Bitwarden). Después te aparece la **bienvenida**: cargá «Luciano Rosano», tu email y tu WhatsApp, que es lo que ven tus clientes.
5. **Backups:** configurar rclone con tu Google Drive (lucianorosanott@gmail.com) una sola vez (comando en `docs/DEPLOYMENT.md`).
6. **Producción:** cuando staging esté bien, aprobar el tag `v1.0.0` (te lo pido yo; nada va a producción sin tu OK).

### Cuentas y claves (cuando quieras)
- **Brevo** (gratis): crear la cuenta, verificar el remitente (ideal con tu dominio) y cargar `BREVO_API_KEY`. Habilita la recuperación de contraseña por email y el resumen diario por mail. Mientras tanto, la contraseña se restablece en el servidor con `pnpm admin reset-password lucianorosanott@gmail.com`.
- **Claude por MCP:** en Configuración → Integraciones creá un token y pegá en tu PC el comando `claude mcp add …` que te muestra. Desde claude.ai hace falta el dominio con HTTPS.
- **GitHub Student Developer Pack** (education.github.com, con tu constancia de la UNGS): da GitHub Pro gratis → protección de ramas en repos privados (y posible dominio gratis por un año).
- **Renombrar este repo** a `prod-agencyos` (Settings → General → Repository name; GitHub deja redirección). Lo pediste como recordatorio; también se puede hacer en otra sesión con Claude.
- **API key gratuita de Google** (PageSpeed/CrUX) → cargala en SEO → Google (`/seo/google`) para ver Lighthouse y Core Web Vitals.
- **Application Passwords de WordPress** de cada sitio (Usuarios → Perfil → Contraseñas de aplicación en cada WordPress) → cargalas en Activos → Monitoreo para ver versiones y plugins.
- **GitHub App**: con el dominio funcionando, entrá a Repositorios y seguí el asistente "Crear la GitHub App" (guardá en Bitwarden lo que muestra una sola vez). Detalle: `docs/runbooks/github-app.md`.
- **Cuenta de API de Anthropic + tope mensual** (agentes internos, F5).
- **Portal de clientes**: con Brevo configurado, las invitaciones se mandan solas y los clientes pueden entrar con "Recibir enlace por email". Sin Brevo, copiá el enlace de invitación (Configuración → Usuarios) y mandalo por WhatsApp. Para compartir archivos con un cliente, en la ficha del archivo activá "Compartir con el cliente" (el archivo tiene que estar vinculado al cliente o a un proyecto suyo).
- **Passkeys**: después del primer ingreso, agregá la huella o Face ID de tu celular y de tu PC en Configuración → Seguridad.
- **Instalá AGENCYOS en el celular** (Chrome → "Agregar a pantalla principal"): así aparece en el menú **Compartir** de cualquier app (WhatsApp, Chrome, Instagram) y lo que compartís cae en la Bandeja. El ícono muestra cuántas notificaciones tenés sin leer.

### Para decidir (vigesimocuarta vuelta: venderlo)
- **Precio**: en `docs/VENTA.md` §7 hay tres modelos (instalación + abono mensual, licencia anual o por usuario) y la cuenta para ponerle número. No puse precios: los decidís vos.
- **Página del producto** (`/producto`): está apagada. Para publicarla, poné `PRODUCT_PAGE=1` en `infra/.env.prod` y reiniciá. Los pedidos de demo te caen en la Bandeja.
- **Términos y privacidad**: ya usan el nombre de cada negocio, pero son un texto base. Antes de vendérselo a alguien, que los revise un abogado.
- **Repositorio de distribución**: nunca clones tu repositorio en el servidor de otro negocio, porque lleva tus documentos, los datos de tus clientes y todo el historial. Creá en GitHub un repositorio **privado** aparte, por ejemplo `agencyos-distribucion`. Lo creás vos: no lo hice porque es un cambio en GitHub. Después corré `infra/scripts/preparar-distribucion.sh ../agencyos-distribucion v1.0.0`, subí lo que genera a ese repositorio y clonalo en el servidor del cliente. Detalle en `docs/VENTA.md` §6, paso 1.
- **Instalación de demo**: para mostrarlo, conviene una instalación aparte con datos inventados que cargues vos (la app no trae datos de ejemplo a propósito). Guion de 15 minutos en `docs/VENTA.md` §5.

### Para probar (vigesimocuarta vuelta: producto vendible)
- **Tu negocio** (Configuración → Tu negocio): revisá nombre, a qué te dedicás, persona de contacto, email, WhatsApp, web y ciudad. Abrí un presupuesto, su enlace público y el portal: todo tiene que decir lo que cargaste.
- **Bienvenida** (`/bienvenida`, también desde Ayuda): elegí «Agencia o estudio web» y mirá cómo queda el menú. Volvé a entrar y elegí «Quiero ver todo» para recuperar todo. No se borra nada.
- **Módulos** (Configuración → Módulos): ahora están en 6 grupos. Apagá, por ejemplo, Trading: desaparece del menú, de `Ctrl+K`, del mapa y de la ayuda. Prendelo y vuelve todo.
- **Primeros pasos** en Hoy: se tildan solos a medida que cargás cosas. Probá «Ocultar» y después «Volver a mostrarlos» desde Ayuda.
- **Ayuda**: en cualquier pantalla tocá **«?»** arriba a la derecha (en el celular, menú → Ayuda). Probá el buscador de `/ayuda` con «cobro» o «portal».
- **Página del producto**: con `PRODUCT_PAGE=1` en tu `.env.local`, abrí `/producto` sin sesión, leé los textos (sobre todo «Lo que todavía no hace») y mandá un pedido de demo de prueba: te tiene que caer en la Bandeja.

### Para probar (vigesimotercera vuelta: Trading y mejora continua)
- **Trading** (menú Personal → Trading): entrá al **panel** y mirá de dónde sale cada precio (proveedor, tipo y hora). Forex del BCE es de referencia diaria: no es un precio para operar.
- **Terminal**:
  - abrí BTC/USDT en 1 m;
  - poné EMA 20, RSI y volumen;
  - dibujá una línea de tendencia y una posición larga;
  - cerrá y volvé a abrir: tiene que estar todo.
  
  Probá **2 y 4 gráficos** con la cruz sincronizada.
- **Si querés Forex o futuros intradía:** exportá velas en CSV desde tu plataforma e importalas en **Trading → Datos**, indicando el proveedor.
- **Estrategias:**
  - creá una desde una plantilla (cruce de EMA) en 1 h;
  - probala y mirá «Supuestos exactos» y «Fuera de muestra»;
  - después armá una **Arena** con 3 estrategias.
  
  Fijate que el puntaje no premia solo la ganancia.
- **Repaso**: elegí una fecha vieja, avanzá vela por vela, operá con stop y objetivo y terminá con un **desafío**. No se puede volver atrás si no lo habilitaste al empezar.
- **Riesgo**: poné tus límites (riesgo por operación, pérdida diaria) y probá una orden en papel que los pase: tiene que bloquearse.
- **Central → Evolución**: tocá **Revisar ahora**. Vas a ver el worker como «Falta configurar» (es correcto: no hay servidor). Aprobá o descartá una propuesta: descartar pide el motivo. Mirá el **Radar** y el **Informe semanal**.
- **Claude por MCP:** con un token con `read:trading`, preguntale «¿qué régimen tiene BTC en 4 h?». Usa `ver_trading_activo`.

### Para probar (vigesimosegunda vuelta: Vida inteligente)
- **Vida → Ajustes → Privacidad**: apagá lo que no vayas a usar (por ejemplo Salud o Aprender). Desaparecen sus pestañas y no se usan para sugerencias; tus datos quedan. Probá **Exportar mis datos** con tu contraseña y guardá el JSON en un lugar seguro (incluye el diario).
- **Mi día**: armá tus 3 prioridades una mañana y cerrá el día a la noche. Mirá el bloque **Fuera del trabajo** (hogar, salidas, viaje, turnos).
- **Semana**: el domingo, leé **Tu semana, con tus datos** y contestá la revisión.
- **Hogar**: cargá 3 o 4 cosas con garantía (heladera, notebook) y un mantenimiento que repitas (filtro del aire, matafuego).
- **Experiencias**: anotá 5 cosas que quieras hacer y poné cuánta plata querés para salidas por mes. Cuando hagas algo, marcalo y puntualo: así aprende qué disfrutás.
- **Perfil**: en unas semanas van a aparecer sugerencias («Disfrutás especialmente…», «Dormís en promedio…»). Validá o descartá: nada se da por cierto sin vos. Agregá 2 o 3 cosas tuyas («rindo mejor a la mañana»).
- **Oportunidades** y **Equilibrio** (desde el Resumen de Vida): leelas una vez por semana; posponé o descartá lo que no te sirva. Si una dimensión no te importa, ponela en «No cuenta».
- Todo se calcula **cuando lo mirás**: no hay nada corriendo en segundo plano ni avisos nuevos.

### Para probar (vigesimoprimera vuelta: objetivos, simulador, predicciones, riesgos, monitoreo y compras)
- En **Central → Objetivos**, creá uno real («vender 20 % más en la librería este trimestre», con el negocio y la meta). Leé el plan, quitá o sumá pasos y aprobalo. Tocá «Avanzar» y mirá qué hizo, qué quedó como tarea y qué espera tu decisión. Empezá con nivel 2; subilo a 4 solo si querés que avance solo cada mañana.
- En **Central → Simulador**, elegí un negocio con meses cargados y probá «subo 10 % el precio» contra «bajo 5 % el costo». Guardá los dos y comparalos.
- En **Central → Predicciones**, mirá las ventas de los próximos meses con su rango. Desde el día 2 de cada mes se guardan solas y vas a ver cuánto acertaron.
- En **Central → Riesgos**, cargá los 3 o 4 que más te preocupan (proveedor único, dólar, un cliente grande) con su plan si pasa.
- En **Central → Monitoreo**, revisá las señales. Si algo se cae, abrí un incidente y anotá qué hiciste.
- En **Central → Compras**, cargá dos cotizaciones reales del mismo producto, mirá cuál conviene y armá la orden. Probá la **calculadora de importación** con una compra real y **confirmá las alícuotas con tu despachante** (las que trae son típicas, sin verificar).

### Para probar (vigésima vuelta: Central, negocios, inteligencia y comité)
- Entrá a **Central** y pedile algo como «¿Cómo vienen las finanzas este mes y qué conviene priorizar?». Mirá quién intervino, dónde no coinciden y las tareas que dejó.
- En **Central → Memoria**, cargá 3 o 4 reglas tuyas (márgenes mínimos, clientes con trato especial, cosas que no querés hacer): las misiones las tienen en cuenta.
- En **Mis negocios**, cargá la librería y la tienda con los últimos meses (o conectá WooCommerce con claves de **solo lectura**). Completá la viabilidad.
- En **Inteligencia**, cargá tus temas y palabras y tocá «Actualizar». Lo que te sirva, pasalo a oportunidad.
- En **Inversiones → Comité**, convocalo sobre un activo tuyo y leé dónde no coinciden.
- En **Central → Informes**, generá el diario y descargá el PDF. Desde mañana se generan solos.
- Para que participen los **agentes de IA**, cargá la API key de Anthropic en `/ia` con un tope mensual (sin clave, todo funciona con motores propios y sin costo).

### Para probar (decimonovena vuelta: vivir de las inversiones y copias de seguridad)
- **Configuración → Datos → Copias de seguridad**: tocá «Hacer una copia ahora» y descargala con tu contraseña. Guardá una en tu PC de vez en cuando (además de las automáticas de cada noche).
- Al cargar tu próxima compra, abrí **«Plan y diario»**: poné el stop y mirá cuánto te sugiere comprar. Al vender, anotá cómo te fue. Después de 10–20 ventas, **Diario y riesgo** empieza a decirte en qué te equivocás más caro.
- En **Diario y riesgo**, revisá tus reglas (1 % por operación, tope 20 %) y ajustalas si querés.
- En **Vivir de rentas**, cargá **cuánto gastás por mes en dólares**: vas a ver tu número de libertad, cuánto te falta y en cuántos años llegás. Cargá los dividendos e intereses que cobres (en cada activo) para que el calendario de cobros sea real.
- En **Simulador → Probar carteras con el pasado**, tocá «Mi cartera de hoy» y compará con la 60/40 o la Permanente.
- Descargá el **Excel completo** desde Operaciones.

### Para probar (decimoctava vuelta: laboratorio de estrategias)
- Entrá a **Inversiones → Estrategias** y probá una **clásica** sobre algo que te interese (por ejemplo, la media de 200 sobre el S&P 500 o Bitcoin). Leé el veredicto y las siete pruebas.
- Tocá **Buscar estrategias**, elegí un activo y un estilo: en uno o dos segundos te muestra las 8 mejores, ordenadas por confianza.
- En **Armar**, sumá o sacá frases y tocá «Probar con el pasado».
- Si alguna te convence, **Guardar y seguir**: te avisa cuando diga comprar o vender. Seguila en papel unas semanas antes de poner plata.
- Ninguna estrategia del pasado garantiza el futuro: el laboratorio está hecho para decirte «no» cuando corresponde.

### Para probar (decimoséptima vuelta: inversiones a fondo e indicador de acciones)
- Entrá a **Inversiones → Mercado**: mirá el **termómetro** (¿miedo o codicia?) y abrí «De qué está hecho».
- En el **Indicador de acciones**, tocá **Lo mío** y abrí la ficha de algo que tengas: leé **Por qué tiene este puntaje**.
- En **Análisis**, cambiá el período y fijate **¿Le ganaste a la inflación y al dólar?** y el **chequeo de salud**.
- En **Simulador**, poné una meta en dólares y los años: te dice la chance de llegar.
- Para que el análisis sea fiel, cargá **todas tus operaciones con su fecha** (compras, ventas, dividendos) y el **broker** de cada activo.
- La primera vez, el worker baja unos 2 años de historia (unos segundos). Si querés ya, tocá «Actualizar» en Mercado.

### Para probar (decimosexta vuelta: dólar y monedas)
- Entrá a **Divisas** (menú Personal). Mirá **Qué conviene hoy** y **Dónde comprar USD 1.000**.
- Si todavía no lo hiciste, cargá tus **cuentas en dólares** en Finanzas (y tus inversiones): así **Cómo te afecta a vos** y «Te toca» usan tus números.
- En **Si sube o baja**, cambiá entre «sube» y «baja» y filtrá por Productos o Servicios.
- Creá una **alerta** (por ejemplo, el MEP baja de un precio que te sirva para comprar).
- Probá la **Calculadora** con un gasto en dólares de la tarjeta para ver cuánto ahorrás pagándolo con dólares propios.
- Las cotizaciones se traen solas varias veces por día con el worker; la historia larga se carga sola la primera vez (unos segundos).

### Para probar (decimoquinta vuelta: organizar tu vida)
- Entrá a **Vida** (menú Personal). Tocá 2 o 3 **ideas de hábitos** (o creá el tuyo con su «¿para qué?») y marcalos hoy desde **Hoy**. Mañana fijate la racha.
- Cargá a tu gente en **Personas**: cumpleaños (con el año, si lo sabés) y cada cuánto querés hablar. Te avisa el día antes.
- En **Papeles**, tocá DNI, Licencia, VTV y Seguro del auto y poné las fechas reales. Solo los ves vos.
- Poné **una meta** con número (por ejemplo, ahorro en US$) y anotá el avance cuando cambie.
- En **Presupuesto**, ponele tope a 3 o 4 categorías de gasto de tu libro personal de Finanzas.
- A fin de mes: **Puntuar este mes** en la rueda y bajá el **Informe del mes (PDF)** para hacer tu revisión.
- Si querés que Claude (MCP) te marque hábitos, creá un token con `read:life` y `write:life`.

### Para probar (decimocuarta vuelta: estudiar una cripto, acción o ETF)
- Entrá a **Inversiones → Estudiar** y tocá **Bitcoin**. Leé el titular, «Por qué se mueve» y «Los días que más se movió» (con las noticias de ese día). Abrí un par de «¿Qué significa?».
- Probá un **CEDEAR** (por ejemplo AAPL, tipo CEDEAR): fijate cómo separa lo que hizo la empresa de lo que hizo el dólar CCL. Y una **acción argentina** (GGAL) para ver cuánto ganó medida en dólares MEP.
- Desde la ficha de uno de tus activos, tocá **Estudiar**: ahí aparece tu resultado, tu tesis y qué conviene según tu plan. Bajá el **PDF**.
- Estudiá uno que no tengas y, si te interesa, tocá **«Seguir este activo»**.
- Avisame si alguna explicación no se entiende o si querés que mire algo más (por ejemplo, dividendos o balances de las empresas).

### Para probar (decimotercera vuelta: decidir, imprimir, avisos y no perderte)
- **¿Conviene?** (menú Agencia, o `G` `D`): probá «Contado o cuotas» con algo que estés por comprar (precio contado, cuotas y la inflación mensual que esperás). Después una venta tuya real: precio, costo, comisión de Mercado Pago y cuántas vendés por mes. Poné una **fecha de revisión** y, ese día, anotá cómo salió.
- **Informes** (menú Agencia, o `G` `Z`): elegí «Este mes» y bajá Ventas, Compras y Tareas; el lunes bajá «Agenda · Esta semana» y pegala en la heladera. Avisame qué informe te falta o qué dato querés de más.
- **Avisos**: en Configuración → Notificaciones están los nuevos (cobros y pagos por vencer, proyectos atrasados o frenados, clientes en riesgo, metas…). Apagá los que te molesten.
- **No perderte**: abrí `/mapa` (también desde `Ctrl/⌘ K` → «Mapa de AGENCYOS»). En Hoy, debajo de los números, aparece «Seguir donde estabas». En `Ctrl/⌘ K` escribí lo que buscás con tus palabras («cuotas», «imprimir», «parcial»).

### Para probar (duodécima vuelta: inversiones)
Está en el menú, grupo **Personal → Inversiones** (solo lo ves vos). No compra ni vende nada: es tu registro.
- **Cargá tus activos** («Agregar activo»): tipo, símbolo (BTC, SPY, GGAL, AL30D…), moneda y broker o billetera (IOL, Binance, Ledger…). Dejá tildado «Precio automático» en cripto, CEDEARs, acciones, ETFs y bonos.
- **Registrá tus compras** con la fecha real, la cantidad (con coma: 0,0025), el precio y la comisión. Si ya tenés varias compras viejas, alcanza con cargar una por activo con tu **precio promedio** y la cantidad total (si querés el historial completo, cargalas todas: el resultado del año y la TIR salen más exactos).
- **FCI, plazos fijos y efectivo**: no tienen precio automático. Cargá la cuota parte o el valor desde «Más» → «Cargar precio» (te recuerda si pasa un mes).
- **El plan**: en «Más» → «Editar datos y plan» escribí **por qué lo tenés**, el **precio objetivo** y el **precio de revisión**, y una fecha para revisarlo. Te avisa cuando llega.
- **Aportes periódicos**: si comprás todos los meses (por ejemplo, US$ 100 de BTC), programalo en «Más» → «Programar aporte periódico». Ese día te llega un aviso que abre la compra con la cantidad calculada.
- **Objetivo de reparto**: en Cartera → «Fijar objetivo» poné qué porcentaje querés de cada tipo (por ejemplo, 50 % CEDEAR, 30 % cripto, 20 % bonos) y mirá «Para volver al plan».
- **Lista de seguimiento**: «Seguir» en lo que te interesa sin tenerlo, con «Comprar si baja a».
- **Informe anual**: en marzo–abril abrí Inversiones → Informe anual y pasale los números a tu contador (más el CSV de operaciones).
- Ojo: los precios del mercado argentino y de EE. UU. vienen de **data912**, un servicio gratuito y no oficial, con demora. Si algún día dejan de actualizarse, queda el último precio y podés cargarlo a mano; avisame y lo cambio por otra fuente.

### Para probar (undécima vuelta: documentos, clientes y firma)
- **Subí tus PDF al Cerebro** (Cerebro → Documentos → «Subir documentos»): contratos, presupuestos de proveedores, apuntes, manuales de clientes. Elegí el cliente y el proyecto si corresponde. Abrí uno y mirá el resumen y los **datos detectados**; tocá «Agendar» en una fecha. Después probá **Cerebro → Preguntar** con algo que esté dentro del PDF («¿cuánto sale el hosting de…?»).
- Si un PDF dice «no se pudo leer el texto», es un escaneo (foto): queda guardado igual. Contame si tenés muchos así (ver pregunta sobre OCR).
- **Salud de clientes** (CRM → Clientes → filtro «Necesitan atención»): entrá a la ficha de uno en Atención o En riesgo y mirá los motivos. Si los umbrales no te cierran (por ejemplo, cuántos días sin hablar es «mucho»), decime los números.
- **Respuestas rápidas** (CRM → Respuestas): revisá las seis de base, cambiales el tono a tu manera y agregá las que más mandás. Después, en la ficha de un cliente, tocá «Respuesta rápida» → «Recordatorio de pago» y abrilo en WhatsApp.
- **Metas del mes** (Negocio, con el rango «Mes» → «Definir metas»): cargá cuánto querés cobrar en pesos y en dólares, cuántos clientes nuevos y cuántos proyectos entregados. En Hoy vas a ver el avance; Negocio te dice si vas atrasado y cuánto te falta por día hábil.
- **Firma del presupuesto**: generá el enlace público de un presupuesto de prueba, abrilo en el celular y aceptalo **firmando con el dedo**. Descargá el «PDF aceptado» y mirá la constancia al pie; en la ficha interna aparece «Aceptación del cliente». Probá también «Prefiero firmar escribiendo mi nombre».

### Para probar (décima vuelta: avisos)
- **Activá las notificaciones en el celular y en la PC** (Configuración → Notificaciones → «Activar en este dispositivo»). Probá el botón «Más tarde» de un aviso sin abrir la app.
- **Elegí tu horario de descanso** y la hora del resumen del día (Configuración → Notificaciones → «Descanso y resúmenes»). Si querés, activá el «Cierre del día».
- En **Notificaciones** probá posponer un aviso para «esta tarde» y archivar otro; con el teclado: J/K para moverte y E para las acciones.
- Agendá una tarea con hora para dentro de 20 minutos: te avisa 15 minutos antes.

### Para probar (novena vuelta: fluidez)
- En el **celular**: abrí «Capturar» y cerrá la hoja arrastrándola hacia abajo; completá una tarea (mirá el tilde y sentí la vibración); cambiá de pantalla desde la barra inferior.
- En la **PC**: pasá el mouse por las tarjetas de proyectos, abrí menús y la paleta (Ctrl+K), cambiá el tema claro/oscuro (botón sol/luna).
- Si algo te resulta lento, mareante o «de más», decime cuál y lo ajusto (o activá «reducir movimiento» en el sistema y todo queda quieto).

### Para probar (octava vuelta: comercios, dólar y vencimientos)
- **Comercio de prueba:** Ajustes → «Formato de impresión» (A4 o ticket 80/58 mm); vendé y tocá «Comprobante»; mirá **Caja** al final del día e imprimí el cierre.
- **Importar productos:** Productos → «Importar» (bajá la plantilla o exportá tus productos, cambiá precios en Excel y volvé a subirlo). **Aumentar precios:** Productos → «Aumentar precios» (probá 10 % con redondeo a $ 10 y después «Deshacer»).
- **Fiado:** vendé eligiendo un cliente y el medio «Cuenta corriente (fiado)»; en Clientes → «Con deuda» entrá a su ficha y registrá un pago.
- **Dólar:** Finanzas → Resumen muestra oficial, MEP y blue (se actualiza solo en el servidor); al cargar un movimiento en dólares tocá «Usar la de hoy».
- **Vencimientos fiscales:** Calendario → «Vencimientos fiscales» (monotributo, recategorización y la fecha de tu certificado de ARCA: 27/10/2028).

### Para probar (séptima vuelta: documentos, remitos y Cerebro)
- **Presupuesto**: abrí uno y mirá la vista previa y el PDF (membrete nuevo, total destacado). Si querés cambiar el nombre, las iniciales o el pie, está en Configuración → Tu negocio.
- **Comprobante y remito**: en un comercio de prueba cargá dirección, teléfono y CUIT en Ajustes → «Datos para comprobantes y remitos», hacé una venta (en el aviso tocá «Comprobante») y un pedido (botones «Remito» y «Con precios»).
- **Cerebro**: probalo en tema claro y oscuro (Configuración → Perfil → tema, o el botón de sol/luna abajo a la izquierda).

### Para probar (quinta vuelta: app, Cerebro, Centro de control y comercios)
- **Instalar la app** en la PC y el celular: Configuración → «App y sin conexión» (botón «Instalar» o las instrucciones de tu equipo). En el iPhone: Safari → Compartir → «Agregar a inicio». Es gratis.
- **Sin conexión**: con la app abierta una vez con internet, poné modo avión y abrila: completá una tarea, capturá algo, escribí una nota. Al volver la señal se sube solo.
- **Preguntar al Cerebro** (Cerebro → «Preguntar»): subí un PDF a la Biblioteca o registrá decisiones en un proyecto y preguntá «¿qué decidimos sobre…?».
- **Centro de control** (menú Sistema → «Centro de control»): agregá una plantilla de skill, creá un objetivo y copiá la instrucción para Claude Code. En tu PC conectá Claude Code a AGENCYOS por MCP (Configuración → Integraciones: creá un token nuevo, así incluye «Ejecutar objetivos») y pegale la instrucción. Vos aprobás el plan y los pasos riesgosos.
- **SaaS para comercios** (menú «Comercios (SaaS)»): creá un comercio de prueba con tu otro email, entrá con el enlace, cargá productos y hacé una venta. Si tenés un lector de códigos de barras USB, funciona en «Vender».

### Para probar cuando tengas un rato (cuarta vuelta)
- **Abonos mensuales** (Finanzas → Abonos): cargá los mantenimientos/hostings/SEO que cobrás todos los meses. El cobro se genera solo el día de facturación y Negocio muestra tu ingreso recurrente.
- **Importar CSV** (Configuración → Datos): subí tu planilla de clientes o el extracto del banco; primero ves la vista previa.
- **Fechas escritas**: en `Ctrl+K` o al crear una tarea escribí «Llamar a Sofía mañana 10hs» o «Entregar el viernes».
- **Informe mensual para un cliente**: en la ficha del cliente, menú «…» → «Informe de octubre · PDF». Revisá que el texto y los datos te sirvan para mandarlo.
- **Capacidad**: en Configuración → Tu negocio cargá tus horas de trabajo por día hábil; en Tareas aparece la carga de la semana (poné estimaciones a las tareas para que sea útil).
- **Automatización «cobro vencido → recordatorio»** (Automatizaciones → plantillas): el email al cliente queda en Aprobaciones.
- **Permisos extra de colaboradores** (Configuración → Usuarios), **un segundo workspace** (selector arriba en la barra lateral) y el **enlace por email** en una cuenta de cliente con 2FA activado.
- **Capacidad de las próximas 6 semanas** (Negocio): poné estimación y fecha a tus tareas y horas incluidas a tus abonos; ahí ves cuánto te queda libre por semana.
- **Presupuesto vs. real** (proyecto → Horas): cargá tu tarifa objetivo (Configuración → Tu negocio) y vinculá el presupuesto aceptado; avisa cuando un proyecto se pasa.
- **Encuesta de satisfacción**: cuando pases un proyecto a «Terminado», tu cliente ve la encuesta en su portal; el resultado aparece en su ficha y en Negocio.
- **Captura sin conexión**: en el celular, poné modo avión, capturá algo y volvé a conectar: se sube solo a la Bandeja.
- **Ajustar abonos por inflación** (Finanzas → Abonos → «Ajustar montos»): probá con un porcentaje y usá «Deshacer» si querés volver.
- **Automatización «presupuesto sin respuesta → seguimiento»** (Automatizaciones → plantillas): te deja una tarea a los 4 días de enviado.
- **Aviso de dispositivo nuevo**: al entrar desde otro navegador o celular te llega una notificación (y un email cuando configures Brevo). Si no fuiste vos, cerrá esa sesión en Configuración → Seguridad.

### Datos para cargar en AGENCYOS
- Revisar la **carga inicial**: tus clientes y proyectos ahora están en un archivo, `docs/contexto/carga-inicial.json`, y ya no en el código, así no viajan a los negocios que compren el sistema. `pnpm admin import-inicial docs/contexto/carga-inicial.json` muestra el plan; con `--aplicar` lo ejecuta. Incluye clientes y proyectos de tu contexto (A4), proyectos personales y los dos vencimientos (Claude Design 14/12/2026, certificado ARCA 27/10/2028). Corregí el archivo antes de aplicarlo, o ajustá después desde la app.
- **Cuentas de dinero** con saldo inicial, **suscripciones** (Claude, Hostinger, dominios, VPS) con montos y fechas, y el **catálogo de servicios** con precios (quedan como tareas en tu Bandeja).
- **Materias y fechas** de la facultad.
- Revisar el **texto base de los presupuestos** (Presupuestos → al crear uno; la plantilla base está en la base de datos) y **tus datos en Configuración → Tu negocio** (nombre «Luciano Rosano», email y WhatsApp 11 5526-0021). **Ya no están fijos en el código**: en una instalación nueva los cargás en la bienvenida, y en la base que ya tenías la migración 0043 copia tu nombre como persona de contacto.
- ⚠️ **Exportar los diseños de LibreríaOS desde Claude Design antes del 14/12/2026** (también quedó como vencimiento en Hoy).

## B. Lo que falta del programa y mejoras propuestas
Todo lo de las fases F1–F6 está construido y probado, más una tercera vuelta de mejoras y escalabilidad (ver ESTADO). Lo que sigue: primero lo que depende de algo tuyo, después ideas ordenadas por valor para tu negocio. Ninguna bloquea el uso diario.

### Depende de algo externo (no se puede cerrar sin vos)
- **Medir en el VPS real**: LCP de Hoy en un celular (Lighthouse CI sobre staging), prueba de carga (`pnpm load:test`, ver `docs/SCALING.md`) y tests visuales con capturas aprobadas.
- **Envío real de emails** (invitaciones, enlace del portal, resumen diario, automatizaciones, presupuestos y recordatorios de cobro): todo programado; falta `BREVO_API_KEY`. Nunca se probó contra Brevo real.
- **Lighthouse y Core Web Vitals en SEO**: falta la API key de Google. **Search Console**: no está hecho (requiere OAuth de Google).
- **Agentes de IA**: probados con un cliente simulado; falta la API key de Anthropic.
- **Repositorios**: probados con GitHub simulado; falta crear la GitHub App con el dominio. Los planes tienen su pantalla propia (no aparecen en `/aprobaciones`).
- **Almacenamiento S3 y varias instancias**: listo para activar (`STORAGE_DRIVER=s3`, réplicas en Compose); conviene cuando uses más de un servidor o quieras los archivos fuera del VPS (Cloudflare R2 tiene 10 GB gratis).
- **Organización inicial de tus repos** (doc 15 §4): desde Claude Code en tu PC.

### Trading y mejora continua: lo que falta (doc 23, `docs/ROADMAP.md`)
- **Forex con bid/ask y spread real:** crear una cuenta de práctica de OANDA (gratis) y cargar el token. Habilita intradía desde 5 s, spread y su monitor.
- **Futuros intradía en vivo** (CME): requiere licencia de datos (vía broker o un proveedor como Databento, con costo). Mientras tanto, CSV.
- **Calendario económico con consenso y previsión:** proveedor pago. Hoy: fechas y datos oficiales publicados (FRED).
- **Noticias de Reuters, Bloomberg, FT, etc.:** licencias pagas; hoy solo fuentes oficiales por RSS.
- **Volume Profile, footprint, DOM y Time & Sales:** necesitan datos tick a tick o de libro. No se simulan.
- **Agentes con IA** (analista narrativo, debate entre agentes, entrenador, informe diario redactado): necesitan la API key de Anthropic. Hoy los agentes de Trading son motores propios con reglas documentadas.
- **Estrategias en Python:** necesitan un entorno aislado (sandbox) fuera del servidor principal. No se ejecuta código del usuario.
- **Brokers** (IBKR, Tradovate, MT5): solo investigación (`docs/API_INTEGRATIONS.md`). **No existe operación real**: si algún día la querés, primero solo lectura, con 2FA para encenderla y con freno de emergencia.
- **Centro de mando configurable** (mover y ocultar módulos) y una **ficha única por activo**.
- **Mejora continua:** banco de pruebas de prompts y modelos, valoración de calidad por ejecución de agentes, y búsqueda de tecnologías nuevas con IA. Todo corre solo **cuando el worker esté desplegado**.

### Vida inteligente: lo que falta (doc 22)
- **Fotos privadas** en Hogar (objetos, facturas, garantías) y en Experiencias (recuerdos): hoy se guarda el enlace; falta subirlas a la Biblioteca como archivo privado de Vida (no visible para admins).
- **Apple Health**: importador del `export.zip` del iPhone (pasos, sueño, entrenamientos). Mientras tanto, CSV.
- **Borrar todo un módulo** de una vez (con confirmación y papelera) y **retención** configurable (p. ej. borrar el diario de más de N años). Hoy se borra elemento por elemento.
- **Avisos** de turnos de salud y mantenimiento del hogar por el worker (hoy se ven en Mi día y en su pantalla, sin aviso propio).
- **Tutor con IA** en Aprender: necesita la API key de Anthropic.

### Producto vendible: lo que falta (doc 24, `docs/VENTA.md` §9)
- **Alta propia y cobro automático** (varios negocios en una sola instalación, con planes): hoy es **una instalación por cliente**. La base ya separa todo por espacio de trabajo; falta el panel de altas, los planes y el cobro.
- **Panel para administrar muchas instalaciones**: actualizar todas juntas y ver su estado desde un lugar.
- **Factura electrónica de ARCA** (ver la idea 2 de abajo): es lo primero que va a preguntar un comprador.
- **Términos y privacidad** revisados por un abogado (texto base con el nombre de cada negocio).
- **Marca en el autenticador y en las passkeys**: hoy dicen «AGENCYOS» (lo ve solo el equipo, no el cliente final).
- **Otros idiomas y monedas**: hoy español de Argentina con pesos y dólares.

### Ideas para hacer crecer el negocio (propuestas, no hechas)
1. **Cobrar online con Mercado Pago**: link de pago en cada cobro, abono y presupuesto aceptado; el webhook lo marca como cobrado y registra el ingreso. Necesita tu cuenta de Mercado Pago y credenciales de producción.
2. **Factura electrónica de ARCA** (monotributo, Factura C): emitir desde un cobro con CAE y PDF (WSAA + WSFE). Necesita el certificado digital de ARCA (ya tenés uno que vence el 27/10/2028) y definir punto de venta.
3. **Envío automático del informe mensual** a cada cliente el día 1 (el PDF ya existe: falta Brevo y elegir a qué clientes se manda).
4. **Aprobación de diseños con anotaciones** en el portal (el cliente marca sobre la imagen o la página, tipo Markup.io).
5. **WhatsApp Business (Cloud API)**: recordatorios de cobro y avisos de entrega por WhatsApp en lugar de email. Necesita cuenta de Meta Business.
6. **Google Calendar en las dos direcciones** y **Gmail → interacciones del CRM** (OAuth de Google).
7. **Pedido de NPS por email** además del portal (falta Brevo) y recordatorio si no responde en una semana.
8. ✅ *Hecho (octava vuelta):* cotización del dólar automática para completar movimientos y presupuestos. Falta: ver Negocio en una sola moneda con esa cotización.
9. **Ajuste automático por IPC** (INDEC) cada N meses en los abonos que elijas, con aviso al cliente un mes antes (hoy el ajuste es manual y masivo).
10. ✅ *Hecho (octava vuelta):* recordatorios fiscales (monotributo, recategorización y certificado de ARCA) como vencimientos periódicos.
11. **Búsqueda semántica** en notas y clientes («¿qué le prometí a la librería sobre envíos?») con embeddings en PostgreSQL (pgvector). Necesita API key o un modelo local.

### Ideas investigadas para la próxima vuelta (diciembre 2026, ordenadas por valor)
Revisé qué ofrecen las herramientas de agencias más usadas (Teamwork, Productive, Moxo, Bonsai, HoneyBook, Dubsado, Copilot, Markup.io) y lo que exige hoy Argentina. Lo que AGENCYOS todavía no tiene y más te serviría:
1. **Cobrar con Mercado Pago** (lo más pedido): link de pago en cada cobro y en el presupuesto aceptado, y **débito automático de abonos** con las suscripciones de Mercado Pago (`preapproval`): el cliente adhiere su tarjeta una vez y cada mes el webhook marca el cobro como pagado. Necesita tu cuenta y credenciales de producción. Fuente: mercadopago.com.ar/developers (Suscripciones).
2. **Factura C electrónica desde un cobro** (WSAA + WSFE de ARCA, con CAE y QR). Tu certificado vence el 27/10/2028. Ojo: ARCA viene ampliando las exigencias de facturación para monotributistas en 2026–2027; confirmá con tu contador qué resolución te aplica antes de hacerlo. Fuente: afip.gob.ar/ws (Factura electrónica).
3. **Pedidos de cambio en el portal** («change requests»): el cliente pide algo fuera del alcance, vos lo cotizás en 1 clic y al aceptarlo se suma al proyecto y a los cobros. Evita el «ya que estás…» gratis. Es una de las funciones más valoradas de los portales de agencias.
4. **Aprobación de diseños con marcas sobre la imagen** (tipo Markup.io): el cliente hace clic sobre la captura o el PDF y deja el comentario ahí; vos los resolvés como lista. Ya existe la base (rondas de revisión y capturas).
5. **Contrato de servicios con firma**, igual que el presupuesto: plantilla con variables, firma dibujada y constancia con huella (reutiliza lo de esta vuelta).
6. **Pronóstico de cobros de los próximos 90 días** con lo que ya hay (abonos, cobros pendientes, presupuestos enviados × probabilidad) y aviso si un mes viene flojo.
7. **Recordatorios de cobro escalonados** (3 días antes, el día, 7 días después) con la respuesta rápida ya armada, y salud del cliente que baja si no paga.
8. **OCR para PDF escaneados** (Tesseract, gratis, en el servidor): que también se lean las fotos de documentos.
9. **Encuesta de satisfacción a mitad de proyecto** (no solo al final) y testimonio pedido automáticamente a los clientes con 9–10.
10. **Tablero de rentabilidad por tipo de servicio** (web, tienda, SEO, mantenimiento): horas reales vs. precio, para saber qué conviene vender más.

### Próximos pasos propuestos para lo nuevo (no hechos)
- **Comercios** (ya hechos: ticket térmico, cierre de caja, importar productos, aumento de precios y fiado): cobro con **Mercado Pago** (link o QR en el punto de venta), **factura electrónica de ARCA** desde la venta, **tienda online** del comercio con su catálogo y stock, **proveedores y órdenes de compra**, **precios por lista** (mayorista/minorista), **variantes** (talle, color), **dominio propio por comercio** y **planes/abonos del SaaS** facturados desde tus Abonos. La venta sin conexión en el comercio también se puede sumar con el mismo mecanismo de la cola.
- **Agente:** ejecución automática en un servidor (con la API de Anthropic, paga) para objetivos que no necesitan tu PC; un **runner que corre las pruebas** del repo y adjunta el resultado; **PR automático** con la GitHub App al terminar.
- **Cerebro:** búsqueda semántica con embeddings (modelo local o API) y OCR para PDFs escaneados (hoy se leen los que tienen texto).
- **Sin conexión:** sumar Calendario y Facultad a la copia local; editar el título y la fecha de las tareas desde `/local`.
- **App de escritorio con instalador** (.exe/.dmg con Tauri): gratis de armar, pero firmarla cuesta (certificado de Windows / cuenta de Apple); sin firma funciona con un aviso. La PWA instalada ya se comporta como app.

- **Inversiones (próximos pasos propuestos, no hechos):** datos fundamentales (P/E, márgenes, deuda) de una fuente gratuita estable; **bonos argentinos** (TIR y paridad de AL30/GD30 con data912) y **ONs**; **fondos comunes** con el valor cuota de la CAFCI; importar operaciones desde el **resumen del broker** (CSV de IOL, Balanz, Cocos); **backtest** del indicador (qué hubiera pasado siguiéndolo); alertas por RSI o por cruce de medias de una acción que no tenés.

### Ecosistema 3.0: lo que falta (detalle en `docs/21-ecosistema-3.md` §5)
- **Debate entre agentes** para decisiones de negocio: necesita la API key de Anthropic.
- **Costos de IA por proveedor, modelo y departamento** con presupuesto global y recomendación de modelo.
- **Menú por centros** (Comando, Agentes, Inteligencia, Operaciones, Conocimiento, Finanzas, Personal) sin duplicar pantallas.
- **Autoevaluación** de motores y agentes con casos de prueba versionados.
- Legal y normativa, reseñas, inmobiliario, energía, negociación, marketing y producto: necesitan fuentes oficiales verificadas o credenciales.
- **Alibaba / 1688** conectados (hoy las cotizaciones se cargan a mano).

### Mejoras técnicas y de UX propuestas
- **Next.js Cache Components / PPR** en Hoy y Negocio (cache por workspace con invalidación por etiqueta): baja el tiempo de servidor de cada pantalla. Pide una migración cuidadosa por la autenticación.
- **Alertas de seguridad**: falta mostrar la ubicación aproximada de cada sesión (requiere una base de geolocalización por IP).
- **Réplica de lectura de PostgreSQL** para reportes pesados y PgBouncer en modo sesión cuando haya muchas instancias (documentado en `docs/SCALING.md`).
- Biblioteca: miniatura de la primera página del PDF en la grilla (hoy hay vista previa en la ficha).
- Portal: selector de workspace para un cliente que está en dos workspaces.
- **Temporizador global** visible en la barra superior: se dejó para después porque suma JS a todas las pantallas (hoy varias están a 1–2 KB del tope de 170 KB); conviene hacerlo junto con una optimización del JS común.
- Importador de Obsidian: no hace falta (arrancás de cero); queda la exportación compatible como salida de emergencia.
