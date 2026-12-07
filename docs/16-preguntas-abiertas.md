# 16 · Información que todavía falta de Luciano

Claude Code debe presentarle a Luciano **solo las preguntas de la fase que va a empezar**, todas juntas en una única lista, y esperar las respuestas.

## Antes de la F0 (bloquean el arranque)
1. **Usuario de GitHub** y autorización para que Claude Code lo use (`gh auth login`).
2. **¿Solicitás el GitHub Student Developer Pack?** Recomendado: da GitHub Pro gratis y, con eso, protección de ramas en repositorios privados. Si no, se sigue igual con convenciones.
3. **¿Dónde está el código que hay que ordenar?** Carpetas de tu PC (facturador Python, etc.) y autorización para traer el código que vive en los servidores (Panel de Sofía, Gestión SCE de Parinama, personalizaciones de WordPress).
4. **¿Hay repositorios en tu GitHub que quieras borrar o dejar fuera de la organización?** Por defecto: nada se borra; lo viejo se archiva.

## Antes de cerrar la F0 / durante la F1
5. **¿Comprás el VPS KVM 2 y el dominio al cerrar la F0** (recomendado, para tener staging real) **o al cerrar la F1?**
   - Si la elección es el KVM 1 por el pago adelantado menor, avisalo.
   - Dominio: ¿nombre? Opción a verificar: el Student Developer Pack incluye ofertas de dominios gratuitos por un año.
6. **Cuenta de Google** para los backups cifrados (rclone a Google Drive). ¿Usamos lucianorosanott@gmail.com?
7. **¿Activamos Brevo ya** (notificaciones por email) o alcanza con las notificaciones push al principio?
8. **Datos para la carga inicial:** confirmar la lista de clientes y proyectos (`contexto/AGENCYOS-CONTEXTO-DEFINITIVO.md`, tabla A4) y pasar los **montos y fechas de tus suscripciones** (Claude, Hostinger, dominios, etc.).
9. **Catálogo de servicios y precios** de la agencia (puede quedar vacío y completarse después; sin precios no se arman presupuestos).
10. **Datos de la agencia para los PDFs:** nombre comercial a mostrar (por ahora "AGENCYOS" o tu nombre), email y WhatsApp de contacto.

## Antes de la F2
11. **Plantilla de presupuesto:** textos de condiciones de pago, validez y exclusiones habituales (Claude propone un borrador para que lo ajustes).

## Antes de la F3
12. **Obsidian:** ¿la importación se hace desde tu PC (con la conexión de Claude a tus carpetas) o subiendo un ZIP del vault?

## Antes de la F5
13. **Presupuesto mensual de IA vía API** (sugerido: US$ 5–10 al inicio) y **proveedor** (Anthropic por defecto). Requiere crear una cuenta de API aparte de tu suscripción de Claude.
14. **Google Search Console:** ¿qué propiedades (sitios) están verificadas y en qué cuenta de Google?

## Antes de la F6
15. **¿Vas a vender AGENCYOS?** Define si se prepara el alta autoservicio, los planes y los términos y la privacidad.
16. **Identidad de la agencia** (nombre, logo, dominio) para el portal de clientes y los PDFs.

## Recordatorios con fecha (se cargan como vencimientos en la F1)
- Exportar los diseños de LibreríaOS desde Claude Design **antes del 14/12/2026**.
- Certificado de producción de ARCA (Librería Uno): **27/10/2028**.

## Preguntas y dudas abiertas (vigesimoprimera vuelta: ecosistema 3.0, 07/12/2026)
Nada bloquea el uso: todo funciona con el valor por defecto indicado.

1. **Nivel de autonomía de los objetivos.** *Por defecto:* 2 (analiza y crea tareas; guardar pronósticos o simulaciones y todo lo de dinero espera tu decisión). Con 4 avanzan solos cada mañana, de a 3 pasos. Lo sensible (dinero, enviar afuera, borrar, permisos) es siempre tuyo. ¿Querés otro nivel de arranque?
2. **Tope de pasos.** *Por defecto:* 3 por tanda y 60 por objetivo (al llegar, se pausa para que lo revises). ¿Te parece bien?
3. **Criterios de las cotizaciones.** *Por defecto:* precio 45 %, demora de entrega 20 %, calificación del proveedor 20 %, plazo de pago 15 % (si falta un dato, su peso se reparte entre los demás). ¿Algún criterio pesa más para vos (por ejemplo, la demora para la tienda)?
4. **Alícuotas de importación.** Las que trae la calculadora son típicas y están marcadas «sin verificar». Si me pasás las de tus productos (posición arancelaria), las dejo como valor por defecto.
5. **Riesgo crítico.** *Por defecto:* probabilidad × impacto ≥ 15 de 25 exige plan de contingencia; al marcarlo revisado, la próxima revisión queda a 30 días. ¿Más o menos estricto?

## Preguntas y dudas abiertas (vigésima vuelta: Central, departamentos e inteligencia, 06/12/2026)
Todo funciona con el valor por defecto. Respondé cuando quieras.

1. **Clave de IA.** *Por defecto:* la Central usa solo motores propios (sin costo). Con la API key de Anthropic cargada (en `/ia`), los agentes de IA participan en las misiones y aparece la síntesis de investigaciones, siempre con tu tope mensual. ¿Querés cargarla y con qué tope?
2. **Tus negocios.** ¿Qué emprendimientos cargo como «Mis negocios» (por ejemplo, la librería y la tienda online)? Si tienen WooCommerce, hacen falta claves **de solo lectura** (WooCommerce → Ajustes → Avanzado → REST API).
3. **Temas de Inteligencia.** *Por defecto:* sin temas propios (mercados vacío; tecnología, seguridad, IA y negocios con fuentes generales). ¿Qué palabras y temas querés seguir (rubros, competidores, tecnologías, activos)?
4. **Hora de los informes.** *Por defecto:* diario 8:20, semanal el lunes 8:30 y mensual el día 1 a las 8:40. ¿Otro horario?
5. **OpenAI, Gemini, ARCA y otras integraciones** quedan «pendientes de configuración» y no se muestran como activas. ¿Cuáles querés de verdad (y para qué)? Así no se suma nada que no vayas a usar.

## Preguntas y dudas abiertas (decimonovena vuelta: inversiones para vivir de rentas y copias, 06/12/2026)
Todo funciona con el valor por defecto. Respondé cuando quieras.

1. **Dónde quedan las copias de la app.** *Por defecto:* en el mismo almacenamiento que los archivos (disco del VPS o S3 si lo configurás), cifradas. ¿Querés que además se suban solas a Google Drive (con rclone, junto con el backup del servidor)?
2. **Retención.** *Por defecto:* 7 diarias, 4 semanales, 12 mensuales y 5 a mano. ¿Más o menos?
3. **Riesgo por operación.** *Por defecto:* 1 % de la cartera y ninguna posición arriba del 20 %. ¿Otros números?
4. **Tasa de retiro y horizonte.** *Por defecto:* 3,5 % por año durante 40 años, con 2,5 % de inflación en dólares. ¿Tu idea es retirarte a qué edad?
5. **Gasto mensual para vivir de rentas.** *Por defecto:* vacío (lo cargás vos en Vivir de rentas). ¿Lo tomamos automáticamente del promedio de gastos personales de Finanzas o Vida?
6. **Impuestos.** *Por defecto:* las simulaciones no descuentan Bienes Personales ni Ganancias. ¿Querés que los estime?
7. **Resumen de la semana.** *Por defecto:* los sábados 10:20, como notificación. ¿Otro día u hora, o también por email?

## Preguntas y dudas abiertas (decimoctava vuelta: laboratorio de estrategias, 06/12/2026)
Todo funciona con el valor por defecto. Respondé cuando quieras.

1. **Costo por operación.** *Por defecto:* 0,5 % por compra o venta (comisión + derechos + diferencia de precio). ¿Tu broker cobra otra cosa?
2. **Qué tan exigente.** *Por defecto:* muy exigente (corrige por haber probado 8 candidatas y tiene topes por pocas operaciones o poca historia). ¿Lo preferís más permisivo, aunque aparezcan más «falsas buenas»?
3. **Señales en Hoy.** *Por defecto:* llegan como notificación. ¿Querés también un bloque en Hoy con lo que dicen tus estrategias seguidas?
4. **Horarios de las señales.** *Por defecto:* 18:55 (después del cierre) los días hábiles y 8:50 todos los días. ¿Otros?
5. **Solo comprado.** *Por defecto:* las estrategias compran y venden, no se ponen «cortas» (no apuestan a la baja), porque en Argentina casi no se puede. ¿Te interesa sumar posiciones cortas para EE. UU. o cripto?
6. **Qué activos aparecen para elegir.** *Por defecto:* los del indicador de acciones, lo que tenés y lo que escribas a mano. ¿Sumamos otros (por ejemplo, bonos o futuros)?

## Preguntas y dudas abiertas (decimoséptima vuelta: inversiones a fondo, 05/12/2026)
Todo funciona con el valor por defecto. Respondé cuando quieras.

1. **Qué acciones entran en el indicador.** *Por defecto:* las 22 del panel líder, 25 de las más seguidas de EE. UU. (Apple, Microsoft, Nvidia, Mercado Libre, Vista, Globant…), Bitcoin, Ether y todo lo que tenés o seguís. ¿Querés sumar alguna (por ejemplo, del panel general o más CEDEARs)?
2. **Cómo se miden las argentinas.** *Por defecto:* en **dólares** (precio ÷ contado con liqui) para que la inflación no las haga parecer alcistas. ¿Preferís verlas en pesos?
3. **Aviso de cambio de tendencia.** *Por defecto:* solo cuando lo que tenés o seguís pasa de alcista a neutral/bajista o al revés, una vez por día. ¿Lo querés más sensible (cada cambio de nivel) o solo para lo que tenés?
4. **Contra qué compararte.** *Por defecto:* S&P 500, panel líder en dólares, Bitcoin y oro. ¿Te sirve otro (Nasdaq, un plazo fijo en dólares, el MERVAL en pesos)?
5. **Tasa sin riesgo para el Sharpe.** *Por defecto:* 4 % anual en dólares (parecido al bono del Tesoro de EE. UU.). ¿Otra?
6. **Simulador.** *Por defecto:* perfil **moderado** (7 % anual en dólares, volatilidad 11 %), con tu cartera de hoy y tu aporte promedio del último año. ¿Preferís que arranque en otro perfil?

## Preguntas y dudas abiertas (decimosexta vuelta: Divisas, 04/12/2026)
Todo funciona con el valor por defecto. Respondé cuando quieras.

1. **¿Con qué dólar se calcula «cómo te afecta»?** *Por defecto:* el **MEP** (si falta, el oficial). ¿Preferís el blue o el oficial?
2. **Dólar tarjeta.** *Por defecto:* el que publica DolarAPI (hoy oficial + 30 % de percepción de Ganancias). Si tu banco cobra otra cosa o cambian las percepciones, lo ajusto.
3. **Aviso de movimiento grande.** *Por defecto:* cuando el oficial, el MEP o el blue se mueven **3 % o más** en el día. ¿Otro umbral o solo algunos dólares?
4. **¿Divisas para tus colaboradores?** *Por defecto:* la ven el dueño y los administradores; los colaboradores no. ¿Los querés sumar?
5. **Más monedas en el banco.** Euro, real, peso chileno y uruguayo vienen de los bancos argentinos; las otras 25 se calculan con el dólar de acá y el Banco Central Europeo. ¿Necesitás alguna que no esté (por ejemplo, peso colombiano o sol peruano)?
6. **Tasa de referencia.** *Por defecto:* la mediana de la TNA de plazo fijo para clientes de los bancos grandes. ¿Usás otra cosa para tus pesos (fondo money market, cuenta remunerada) y querés compararla con esa?

## Preguntas y dudas abiertas (decimoquinta vuelta: Vida, 04/12/2026)
Todo funciona con el valor por defecto. Respondé cuando quieras.

1. **Hora del aviso de hábitos.** *Por defecto:* 20:30, solo si te falta alguno. ¿Preferís otra hora (o uno a la mañana con lo del día)?
2. **Revisión semanal.** *Por defecto:* Vida no entra en la Revisión semanal (está el informe mensual con espacio para escribir). ¿Querés un paso «Vida» con los hábitos de la semana y las metas?
3. **Presupuesto.** *Por defecto:* se arma sobre las categorías de gasto de Finanzas (todos los libros). ¿Querés que cuente solo tu libro personal?
4. **Diario.** Muchas apps de «Life OS» suman un diario corto (una línea por día, ánimo del 1 al 5). Hoy podés usar la nota diaria. ¿Querés el ánimo diario dentro de Vida, con su gráfico?

## Preguntas y dudas abiertas (decimocuarta vuelta: estudiar activos, 04/12/2026)
Todo funciona con el valor por defecto. Respondé cuando quieras.

1. **Explicación con IA.** *Por defecto:* la explicación sale de reglas fijas con los números reales (sin costo y siempre igual). Si cargás la API key de Anthropic (Configuración → IA), se puede sumar un resumen redactado por Claude que lea las noticias completas y te cuente el contexto. ¿Lo querés? (Tiene un costo chico por estudio.)
2. **Noticias en inglés.** *Por defecto:* busca en castellano y, si hay pocas, suma titulares en inglés (pasa mucho con acciones de EE. UU. y cripto chicas). ¿Preferís solo en castellano?
3. **Con qué lo compara.** *Por defecto:* cripto contra Bitcoin (y Bitcoin contra el Nasdaq), acciones y ETFs de EE. UU. contra el S&P 500, CEDEARs contra el CEDEAR de SPY. Las acciones argentinas todavía no se comparan con el Merval (no hay una fuente gratis confiable del índice). ¿Querés que lo compare contra otra cosa (por ejemplo, el dólar o el plazo fijo)?
4. **Datos de empresas** (ganancias, deuda, dividendos, valuación P/E). Las fuentes gratis son pocas e inestables; con una clave gratuita de un proveedor (por ejemplo, Financial Modeling Prep) se pueden sumar. ¿Te interesa?

## Preguntas y dudas abiertas (decimotercera vuelta: decidir, imprimir y avisos, 04/12/2026)
Todo funciona con el valor por defecto. Respondé cuando quieras.

1. **Inflación por defecto en «Contado o cuotas».** *Por defecto:* la escribís vos cada vez (sugerencia 2 % mensual). ¿Querés que la tome sola de un dato público (por ejemplo, la última inflación del INDEC)?
2. **Informes en papel.** *Por defecto:* A4 vertical, membrete Luciano Rosano. ¿Preferís **carta** u **oficio**, o algún informe apaisado (por ejemplo, Ventas con más columnas)?
3. **Informe automático.** ¿Querés que el **lunes a la mañana** te llegue por email el PDF de la agenda de la semana y el primer día del mes el de ventas y compras del mes anterior? (Necesita Brevo.)
4. **Horario de los avisos del día.** *Por defecto:* 8:40 (después del resumen de las 8:00). ¿Otro horario?
5. **«Seguir donde estabas»** se guarda en cada dispositivo (no se sincroniza entre la PC y el celular). ¿Te sirve así o lo querés igual en los dos?

## Preguntas y dudas abiertas (duodécima vuelta: inversiones, 04/12/2026)
Todo funciona con el valor por defecto. Respondé cuando quieras.

1. **¿Con qué dólar sumo los activos en pesos?** *Por defecto:* **MEP** (el que se usa para inversiones); si falta, blue y si falta, oficial. ¿Preferís **CCL** (contado con liquidación, el de los CEDEARs)? Se agrega en una línea si querés.
2. **Método de costo.** *Por defecto:* **promedio ponderado** (el que usan la mayoría de los brokers argentinos en sus resúmenes). Para Ganancias algunos contadores piden **PEPS/FIFO** (primero entrado, primero salido). ¿Tu contador usa alguno en particular?
3. **Impuestos en el informe.** El informe junta los números (ventas, dividendos, rentas, valuación al 31/12 y dólar oficial comprador), pero **no calcula impuestos**: las exenciones (por ejemplo, de algunas ventas de CEDEARs, acciones y bonos para personas humanas) cambian seguido. ¿Querés que agregue columnas para lo que te pida tu contador?
4. **Importar desde tu broker o exchange.** Hoy las operaciones se cargan a mano (con vista previa). ¿Qué usás (IOL, Balanz, Cocos, Bull Market, Binance, Lemon, Belo…)? Si me pasás un CSV de ejemplo de cada uno (sin datos personales), armo el importador.
5. **Saldos de billeteras cripto por dirección** (solo lectura, con la dirección pública, sin claves): ¿tenés criptos en una billetera propia (Ledger, MetaMask)? Se puede leer el saldo sin ninguna clave.
6. **Fuente de precios argentinos.** *Por defecto:* data912 (gratis, no oficial, con demora). Si algún día preferís una fuente paga y oficial (por ejemplo, la API de tu broker), avisame.
7. **¿Inversiones en Hoy?** *Por defecto:* no aparecen en Hoy (es personal y Hoy lo usás para la agencia). Los avisos (objetivo, revisión, aportes) sí llegan a la campana. ¿Querés un bloque chico en Hoy con el valor de la cartera?

## Preguntas y dudas abiertas (undécima vuelta, 04/12/2026)
Nada de esto bloquea el uso: todo funciona con el valor por defecto indicado. Respondé cuando puedas (alcanza con un mensaje con los números).

1. **Firma de presupuestos: ¿alcanza la firma electrónica?** Lo que hace AGENCYOS es **firma electrónica** (Ley 25.506, art. 5): es válida, pero si el cliente la desconoce, te toca probarla a vos. Por eso se guarda la firma, IP, navegador, fecha y la huella SHA-256 del contenido. La **firma digital** (art. 2, con certificado de un certificador licenciado) da presunción de autoría, pero el cliente necesitaría su propio certificado: no tiene sentido para presupuestos de una agencia chica. *Por defecto:* firma electrónica. *Duda:* para montos grandes, ¿querés además un **contrato** firmado (ver idea 5 en PENDIENTES)?
2. **Copia exacta del PDF aceptado.** Hoy el PDF aceptado se vuelve a generar desde los datos guardados y la huella dice si cambió algo. Se puede además **guardar una copia fija del PDF** en la Biblioteca al momento de aceptar (ocupa ~100 KB por presupuesto) y, más adelante, un **sello de tiempo** de un tercero (RFC 3161). *Por defecto:* sin copia fija. ¿Lo sumo?
3. **Feriados 2027 en adelante.** Las metas usan los feriados nacionales calculados por ley para cualquier año, con las reglas de traslado (2026 verificado contra el calendario oficial). Si el Gobierno mueve uno por decreto, se agrega en una línea. Los **días no laborables con fines turísticos** («puentes») de 2027 los fija el Gobierno cada año y todavía pueden cambiar. *Por defecto:* se cuentan como hábiles. ¿Querés tratarlos como no hábiles (vos no trabajás esos días)?
4. **¿Qué es un «cliente nuevo»** para la meta? *Por defecto:* un cliente dado de alta como activo en el mes, o un prospecto que pasó a activo (a mano o al ganar una oportunidad). ¿Te sirve así o preferís contar solo presupuestos aceptados?
5. **Metas en dólares.** Hoy cobros en ARS y en USD son metas separadas. ¿Preferís **una sola meta en pesos** sumando los dólares a la cotización del día (oficial, MEP o blue)?
6. **Umbrales de la salud de clientes.** *Por defecto:* Sana ≥ 75, Atención 50–74, En riesgo < 50; resta puntos sin conversación en 30 días (más a los 60), por cobros vencidos, encuesta baja, proyectos bloqueados o frenados, entregas con cambios, sitio caído y vencimientos de dominio/certificado. ¿Algún número no refleja cómo trabajás (por ejemplo, clientes de mantenimiento con los que hablás cada 3 meses)?
7. **PDF escaneados (OCR).** ¿Tenés muchos documentos escaneados o fotos? Si sí, se puede sumar OCR gratuito (Tesseract) en el servidor; suma ~100 MB a la imagen y tarda unos segundos por página.
8. **Respuestas rápidas:** ¿las seis de base suenan como vos? Si me pasás 3 o 4 mensajes reales que mandás seguido (sin datos de clientes), los dejo cargados con tu tono.
