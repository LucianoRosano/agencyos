/**
 * Ayuda integrada (vuelta 24): cómo se usa cada sección, guías paso a paso, glosario y preguntas frecuentes.
 * Escrito para cualquier persona, sin jerga. Solo describe lo que la app hace hoy: si algo cambia en una pantalla,
 * se cambia acá también (tests/unit/help.test.ts controla que ninguna sección del menú quede sin ayuda).
 * Datos puros: lo usan la hoja «?» (se descarga recién al abrirla) y la página /ayuda.
 */

export type SectionHelp = { start: string[]; tip?: string };

/** Cómo empezar en cada sección del menú. La descripción y «qué hay adentro» salen de APP_MAP (shell/app-map.ts). */
export const SECTION_HELP: Record<string, SectionHelp> = {
  hoy: {
    start: [
      "Ves lo que vence hoy, lo atrasado, la agenda y la plata por cobrar y pagar, todo junto.",
      "Elegí hasta tres tareas en «Foco de hoy» para saber qué hacer primero.",
      "Con «Personalizar» mostrás, ocultás u ordenás los bloques.",
    ],
    tip: "Si algo no aparece, revisá el espacio elegido arriba: filtra Hoy, proyectos y tareas.",
  },
  bandeja: {
    start: [
      "Capturá cualquier cosa al pasar con la tecla C o el botón + (una idea, una tarea, un gasto, un link).",
      "Cuando tengas un rato, entrá acá y procesá cada cosa: convertila en tarea o nota, programala o descartala.",
    ],
    tip: "La bandeja vacía es la meta: lo que queda acá todavía no está ordenado.",
  },
  central: {
    start: [
      "Escribí un pedido en lenguaje común («armá el plan de lanzamiento de la tienda»).",
      "La Central arma un plan, reparte el trabajo entre los agentes y junta las respuestas.",
      "Lo que implique mandar algo afuera, mover plata o borrar datos queda esperando tu aprobación.",
    ],
    tip: "Necesita la IA conectada (sección IA). Sin clave, la Central no ejecuta nada.",
  },
  negocio: {
    start: ["Mirá cómo viene el mes: ingresos, gastos, clientes nuevos y el embudo de ventas.", "Cargá metas del mes para ver si vas a llegar."],
    tip: "Los números salen de Finanzas, Clientes y Presupuestos: si están al día, esto también.",
  },
  clientes: {
    start: [
      "Tocá «Nuevo cliente» y cargá el nombre y cómo contactarlo.",
      "En la ficha de cada cliente anotás las charlas, ves sus proyectos, presupuestos y lo que te debe.",
      "En Oportunidades seguís cada venta posible hasta que se gana o se pierde.",
    ],
    tip: "Podés importar una charla de WhatsApp exportada para no copiar a mano.",
  },
  proyectos: {
    start: [
      "Tocá «Nuevo proyecto» y elegí una plantilla: trae las etapas y las tareas típicas.",
      "Anotá siempre el próximo paso: es lo que aparece en Hoy.",
      "Si algo te frena, cargalo como bloqueo para que no se pierda.",
    ],
    tip: "Un presupuesto aceptado puede crear el proyecto solo.",
  },
  tareas: {
    start: [
      "Tocá «Nueva tarea» o capturala con la tecla C.",
      "Poné fecha a lo que tiene fecha; lo demás queda en «Sin fecha».",
      "Marcala hecha con el círculo de la izquierda: si te equivocás, tocá «Deshacer».",
    ],
  },
  presupuestos: {
    start: [
      "Tocá «Nuevo presupuesto», elegí el cliente y agregá los ítems (o tus servicios guardados).",
      "Revisalo en PDF con tu marca.",
      "Desde «Enlace», copialo o mandalo por WhatsApp: el cliente lo ve, lo descarga y lo acepta con su firma.",
      "Al aceptarlo, se crean los cobros pendientes y, si querés, el proyecto.",
    ],
    tip: "Cargá tus servicios con precio en «Servicios» y armás cada presupuesto en un minuto.",
  },
  finanzas: {
    start: [
      "Creá tus cuentas (banco, efectivo, billetera virtual).",
      "Registrá cada cobro y cada gasto en Movimientos.",
      "En «Por cobrar» y «Por pagar» ves qué vence; desde ahí registrás el cobro cuando entra la plata.",
    ],
    tip: "Las suscripciones y los abonos mensuales se repiten solos cada mes.",
  },
  sitios: {
    start: [
      "Tocá «Nuevo sitio» y vinculalo con su cliente.",
      "Cargá contenidos y requisitos, y seguí el checklist de lanzamiento.",
      "Abrí rondas de revisión: el cliente las ve en su portal.",
    ],
  },
  activos: {
    start: ["Agregá los dominios, hostings y certificados de tus clientes.", "Te avisa antes de que algo venza y, si lo activás, si un sitio se cae."],
    tip: "Las contraseñas no se guardan acá: anotá dónde están (por ejemplo, en qué bóveda de Bitwarden).",
  },
  seo: {
    start: ["Elegí un sitio y tocá «Auditar».", "Mirá los problemas por página y convertí los importantes en tareas."],
    tip: "Podés programar auditorías y bajar el resultado en PDF o CSV.",
  },
  repositorios: {
    start: [
      "Conectá GitHub con el botón de la pantalla (se crea una app propia con permisos limitados).",
      "Vas a ver cada repositorio con su tipo, estado y salud.",
      "Los cambios grandes se arman como plan y no se aplican sin tu aprobación.",
    ],
  },
  informes: {
    start: ["Elegí qué querés imprimir (ventas, gastos, tareas, agenda…).", "Elegí el período y descargá el PDF."],
    tip: "Son datos reales al momento de bajarlos: sirven para el contador o para archivar.",
  },
  conviene: {
    start: [
      "Tocá «Nueva evaluación» y elegí qué querés decidir (vender, comprar, pagar en cuotas, arrancar un negocio).",
      "Cargá los números que sepas: te da un veredicto con pros, contras y el porqué.",
      "Después anotá cómo salió para aprender de cada decisión.",
    ],
  },
  comercios: {
    start: [
      "Creá un comercio para un cliente con local (librería, kiosco, almacén).",
      "El comercio recibe un enlace para entrar con sus usuarios en /comercio: ventas, stock, pedidos y reportes.",
    ],
  },
  biblioteca: {
    start: ["Subí logos, imágenes, documentos y fuentes, ordenados por cliente o proyecto.", "Cada archivo guarda sus versiones."],
  },
  negocios: {
    start: [
      "Cargá cada negocio propio o idea que estés estudiando.",
      "Sumá los resultados del mes (o conectá WooCommerce), los precios de la competencia y los proveedores.",
      "Hacé el estudio de viabilidad antes de invertir en una idea nueva.",
    ],
  },
  inversiones: {
    start: [
      "Tocá «Agregar activo» y cargá lo que tenés (cripto, acciones, ETFs, bonos).",
      "Registrá cada compra y venta en Operaciones: la cartera se calcula sola.",
      "En «Estudiar un activo» ves por qué sube o baja, con fuentes.",
    ],
    tip: "Es para ordenarte y estudiar: no compra ni vende nada por vos.",
  },
  trading: {
    start: [
      "Abrí el Terminal para ver gráficos con indicadores y dibujos.",
      "Probá una estrategia con datos del pasado y costos reales antes de usarla.",
      "Practicá en papel (sin dinero real) y llevá el diario de cada operación.",
    ],
    tip: "Nada en Trading opera dinero real. Cada dato muestra de qué fuente viene y qué tan actualizado está.",
  },
  divisas: {
    start: [
      "Mirá todos los dólares (oficial, MEP, blue, CCL, tarjeta, cripto) con la brecha y cómo vienen.",
      "Usá la calculadora para pasar de una moneda a otra.",
      "Creá alertas para que te avise cuando un precio cruza el valor que elegís.",
    ],
    tip: "Las cotizaciones se traen solas varias veces por día de fuentes públicas.",
  },
  vida: {
    start: [
      "Empezá por un hábito para hoy y marcalo cuando lo hagas.",
      "Sumá a tu gente (cumpleaños), los papeles que vencen (DNI, VTV, seguros) y una meta.",
      "Una vez por mes puntuás cómo estás en cada área de tu vida.",
    ],
    tip: "Solo lo ves vos. Podés apagar cada parte en Ajustes → Privacidad dentro de Vida.",
  },
  notas: {
    start: [
      "Tocá «Nueva nota» o empezá desde una plantilla.",
      "Enlazá notas escribiendo [[ y el nombre de otra nota.",
      "Usá la nota del día para lo que pasa hoy.",
    ],
  },
  cerebro: {
    start: [
      "Subí documentos (PDF, Word) con «Subir documentos».",
      "Tocá «Preguntar» y escribí tu pregunta: responde con lo que guardaste y te muestra de dónde lo sacó.",
    ],
    tip: "Cuanto más guardás (notas, decisiones, documentos), mejor responde.",
  },
  inteligencia: {
    start: [
      "Mirá las noticias ordenadas por lo que te importa, siempre con fuente y fecha.",
      "Sumá tus temas para que te avise cuando aparece algo relevante.",
    ],
  },
  calendario: {
    start: ["Todo lo que tiene fecha aparece acá: tareas, cobros, pagos, vencimientos y evaluaciones.", "Cambiá entre día, semana, mes o agenda."],
  },
  facultad: {
    start: ["Tocá «Nueva materia» y cargá sus parciales y finales.", "Anotá las notas a medida que las tengas: calcula tu promedio solo."],
  },
  control: {
    start: ["Creá un objetivo («publicar la tienda», «arreglar el pago»).", "El agente arma el plan; vos lo aprobás y supervisás cada paso."],
  },
  revision: {
    start: [
      "Una vez por semana, seguí los cinco pasos: bandeja, proyectos, ponerse al día, plata y focos de la semana.",
      "Al terminar queda una nota guardada en el Cerebro.",
    ],
  },
  automatizaciones: {
    start: [
      "Tocá «Nueva regla» o empezá desde una plantilla.",
      "Elegí cuándo se dispara (cuando pasa algo o a cierta hora), las condiciones y qué hace.",
      "Lo que sale hacia un cliente pasa primero por Aprobaciones.",
    ],
  },
  ia: {
    start: [
      "Tocá «Conectar Anthropic» y pegá la clave de tu cuenta.",
      "Desde ahí se activan los agentes internos; mientras no haya clave, no aparece ningún botón de IA.",
    ],
    tip: "El uso de la IA lo paga tu cuenta de Anthropic. Acá ves cuánto se gastó.",
  },
};

/** Pantallas que no están en el menú. Se elige la de prefijo más largo. */
export const PAGE_HELP: { prefix: string; title: string; what: string; start: string[] }[] = [
  {
    prefix: "/configuracion/workspace",
    title: "Tu negocio",
    what: "Los datos que ven tus clientes: nombre, contacto, teléfono, web y ciudad.",
    start: ["Completá el nombre del negocio y la persona de contacto.", "Se usan en presupuestos, portal, emails y páginas legales."],
  },
  {
    prefix: "/configuracion/modulos",
    title: "Módulos",
    what: "Qué secciones aparecen en el menú.",
    start: ["Prendé solo lo que usás: el menú queda más corto.", "Apagar no borra nada: al volver a prender, está todo como lo dejaste."],
  },
  {
    prefix: "/configuracion/usuarios",
    title: "Usuarios",
    what: "Quién más entra a tu AGENCYOS y qué puede ver.",
    start: [
      "Invitá a un colaborador (ve solo sus proyectos y tareas) o a un cliente (ve su portal).",
      "Cada invitación es un enlace que vence; podés desactivar a alguien cuando quieras.",
    ],
  },
  {
    prefix: "/configuracion/datos",
    title: "Datos",
    what: "Copias de seguridad, exportar todo e importar desde planillas.",
    start: ["Se hace una copia cifrada cada noche.", "Podés bajar todo en un archivo o importar clientes y movimientos desde una planilla."],
  },
  {
    prefix: "/configuracion/actividad",
    title: "Actividad",
    what: "Todo lo que pasó en la cuenta: quién hizo qué y cuándo.",
    start: [
      "En «Actividad» ves lo que se fue haciendo, lo más nuevo arriba.",
      "En «Auditoría» está el registro que no se puede borrar: accesos, permisos, exportaciones y cambios de la cuenta.",
    ],
  },
  {
    prefix: "/configuracion",
    title: "Configuración",
    what: "Tu cuenta, la seguridad, los avisos, tu negocio y las secciones.",
    start: ["Perfil y Seguridad son tuyos.", "Tu negocio, Módulos y Usuarios cambian la cuenta para todos."],
  },
  {
    prefix: "/bienvenida",
    title: "Bienvenida",
    what: "Carga el negocio y arma el menú según cómo lo vas a usar.",
    start: ["Completá los datos del negocio.", "Elegí un perfil: después podés ajustar cada sección en Configuración → Módulos."],
  },
  {
    prefix: "/notificaciones",
    title: "Notificaciones",
    what: "Lo que necesita tu atención.",
    start: ["Posponé lo que no es para ahora y archivá lo resuelto.", "Elegí qué te llega y por dónde en Configuración → Notificaciones."],
  },
  {
    prefix: "/papelera",
    title: "Papelera",
    what: "Lo que borraste, durante 30 días.",
    start: ["Tocá «Restaurar» para recuperarlo.", "Pasados los 30 días se borra solo."],
  },
  {
    prefix: "/aprobaciones",
    title: "Aprobaciones",
    what: "Lo que la IA propone y no tiene permiso para hacer sola.",
    start: ["Revisá cada propuesta y aprobala o rechazala.", "Nada de esto se ejecuta sin tu OK."],
  },
  {
    prefix: "/espacios",
    title: "Espacios",
    what: "Separan tu trabajo (por ejemplo: agencia y personal).",
    start: ["Todo pertenece a un espacio.", "El selector de la barra de arriba filtra Hoy, proyectos y tareas."],
  },
  {
    prefix: "/foco",
    title: "Modo foco",
    what: "Una sola tarea en pantalla, con temporizador.",
    start: ["Elegí la tarea y arrancá el temporizador.", "Al terminar, marcala hecha y seguí con la próxima."],
  },
  {
    prefix: "/mapa",
    title: "Mapa",
    what: "Dónde está cada cosa y para qué sirve.",
    start: ["Buscá la sección por lo que querés hacer.", "Atajo: G y la letra de la sección (G T = Tareas)."],
  },
  {
    prefix: "/ayuda",
    title: "Ayuda",
    what: "Guías, glosario y preguntas frecuentes.",
    start: ["Buscá una palabra arriba.", "En cualquier pantalla, el botón «?» te explica esa pantalla."],
  },
];

export type GuideStep = { text: string; href?: string };
export type Guide = { key: string; title: string; module?: string; ownerOnly?: boolean; steps: GuideStep[] };

/** Guías paso a paso de lo que más se hace. `module`: solo se muestra si ese módulo está prendido. */
export const GUIDES: Guide[] = [
  {
    key: "cliente",
    title: "Cargar un cliente nuevo",
    module: "crm",
    steps: [
      { text: "Entrá a Clientes y tocá «Nuevo cliente».", href: "/crm/clientes/nuevo" },
      { text: "Completá el nombre y un contacto (email o WhatsApp)." },
      { text: "Desde su ficha anotás cada charla y ves todo lo que tiene con vos." },
    ],
  },
  {
    key: "presupuesto",
    title: "Mandar un presupuesto y que el cliente lo acepte",
    module: "quotes",
    steps: [
      { text: "Entrá a Presupuestos y tocá «Nuevo presupuesto».", href: "/presupuestos/nuevo" },
      { text: "Elegí el cliente, agregá los ítems y revisá el total." },
      { text: "Tocá «Enlace» y copialo o mandalo por WhatsApp." },
      { text: "El cliente lo abre, lo descarga y lo acepta con su firma. Te llega el aviso." },
      { text: "Al aceptarse se crean los cobros pendientes y, si lo elegís, el proyecto." },
    ],
  },
  {
    key: "proyecto",
    title: "Arrancar un proyecto",
    module: "projects",
    steps: [
      { text: "Entrá a Proyectos y tocá «Nuevo proyecto».", href: "/proyectos/nuevo" },
      { text: "Elegí una plantilla: trae las etapas y tareas típicas." },
      { text: "Anotá el próximo paso. Es lo que vas a ver en Hoy." },
    ],
  },
  {
    key: "cobro",
    title: "Registrar un cobro",
    module: "finance",
    steps: [
      { text: "Entrá a Finanzas → Por cobrar.", href: "/finanzas/por-cobrar" },
      { text: "Buscá el cobro y tocá «Registrar cobro» cuando entra la plata." },
      { text: "Si no estaba previsto, cargalo directo en Movimientos.", href: "/finanzas/movimientos" },
    ],
  },
  {
    key: "portal",
    title: "Darle acceso a un cliente a su portal",
    ownerOnly: true,
    steps: [
      { text: "Entrá a Configuración → Usuarios.", href: "/configuracion/usuarios" },
      { text: "Invitá con el rol «Cliente» y elegí de qué cliente es." },
      { text: "Se crea un enlace de invitación: le llega por email si el envío está configurado; si no, copialo y mandalo por WhatsApp." },
      { text: "En su portal ve sus proyectos, presupuestos, entregas y archivos, y nada más." },
    ],
  },
  {
    key: "equipo",
    title: "Sumar a alguien de tu equipo",
    ownerOnly: true,
    steps: [
      { text: "Entrá a Configuración → Usuarios.", href: "/configuracion/usuarios" },
      { text: "Invitá con el rol «Colaborador» y elegí en qué proyectos trabaja." },
      { text: "Ve solo sus proyectos y tareas; nunca tus números ni lo personal." },
    ],
  },
  {
    key: "marca",
    title: "Poner tu marca",
    ownerOnly: true,
    steps: [
      { text: "Entrá a Configuración → Tu negocio.", href: "/configuracion/workspace" },
      { text: "Completá el nombre, a qué te dedicás y la persona de contacto." },
      { text: "Aparecen en los presupuestos, el portal de clientes, los emails y las páginas legales." },
    ],
  },
  {
    key: "menu",
    title: "Achicar el menú",
    ownerOnly: true,
    steps: [
      { text: "Entrá a Configuración → Módulos.", href: "/configuracion/modulos" },
      { text: "Destildá lo que no usás y guardá." },
      { text: "No se borra nada: lo volvés a prender cuando quieras." },
    ],
  },
  {
    key: "papelera",
    title: "Recuperar algo que borraste",
    steps: [
      { text: "Justo después de borrar, tocá «Deshacer» en el aviso de abajo." },
      { text: "Si ya pasó, entrá a la Papelera y tocá «Restaurar» (hasta 30 días).", href: "/papelera" },
    ],
  },
  {
    key: "copia",
    title: "Tener una copia de todo",
    ownerOnly: true,
    steps: [
      { text: "Se hace una copia cifrada cada noche." },
      { text: "Para una ya, entrá a Configuración → Datos y tocá «Hacer una copia ahora».", href: "/configuracion/datos" },
      { text: "Para llevarte todo en un archivo, usá «Exportar todo»." },
    ],
  },
  {
    key: "celular",
    title: "Usarlo en el celular como una app",
    steps: [
      { text: "Entrá a Configuración → App y sin conexión y seguí los pasos para tu teléfono.", href: "/configuracion/app" },
      { text: "En iPhone: Safari → Compartir → «Agregar a inicio». En Android: Chrome → ⋮ → «Instalar app»." },
      { text: "Sin señal podés seguir capturando: se guarda y se manda cuando vuelve la conexión." },
    ],
  },
  {
    key: "buscar",
    title: "Encontrar cualquier cosa",
    steps: [
      { text: "Tocá la lupa o apretá Ctrl/⌘ K." },
      { text: "Escribí lo que buscás, aunque no sepas en qué sección está («gastos», «firma», «parcial»)." },
      { text: "El Mapa muestra todas las secciones con lo que hay adentro.", href: "/mapa" },
    ],
  },
];

/** Glosario: cada palabra que aparece en AGENCYOS, dicha simple. */
export const GLOSSARY: { term: string; plain: string; module?: string }[] = [
  {
    term: "Abono mensual",
    plain: "Lo que un cliente te paga todos los meses por un servicio fijo (mantenimiento, soporte). Se repite solo.",
    module: "finance",
  },
  {
    term: "Agente",
    plain: "Un asistente de IA con una tarea concreta (por ejemplo, revisar presupuestos). Propone; las acciones importantes las aprobás vos.",
    module: "ai",
  },
  { term: "Aprobación", plain: "Algo que la IA o una automatización quiere hacer y espera tu OK antes de ejecutarse." },
  { term: "Automatización", plain: "Una regla del tipo «cuando pase esto, hacé aquello» que corre sola.", module: "automations" },
  { term: "Bandeja", plain: "El lugar donde cae todo lo que capturás rápido, para ordenarlo después.", module: "inbox" },
  { term: "Bloqueo", plain: "Algo que frena un proyecto (falta un dato del cliente, un acceso, un pago).", module: "projects" },
  { term: "Cerebro", plain: "Todo lo que guardaste (notas, documentos, decisiones) para preguntarle como a una persona.", module: "brain" },
  { term: "Copia de seguridad", plain: "Una foto cifrada de todos tus datos para recuperarlos si algo sale mal. Se hace cada noche." },
  { term: "Deshacer", plain: "El botón que aparece unos segundos después de cambiar o borrar algo, para volver atrás." },
  { term: "Embudo de ventas", plain: "Las etapas por las que pasa una venta posible: contacto, reunión, presupuesto, ganada o perdida.", module: "crm" },
  { term: "Entrega", plain: "Una parte del trabajo que le mostrás al cliente para que la apruebe o pida cambios.", module: "projects" },
  { term: "Espacio", plain: "Una forma de separar tu trabajo (por ejemplo, agencia y personal). El selector de arriba filtra por espacio." },
  { term: "Módulo", plain: "Una sección del menú que podés prender o apagar. Apagarla no borra nada." },
  { term: "Oportunidad", plain: "Una venta posible con un cliente, desde el primer contacto hasta que se gana o se pierde.", module: "crm" },
  { term: "Papelera", plain: "Donde va lo que borrás. Se puede recuperar durante 30 días." },
  { term: "Plantilla", plain: "Un modelo para no empezar de cero: proyectos con sus etapas, notas con su formato, reglas armadas." },
  { term: "Por cobrar / Por pagar", plain: "La plata que te deben y la que debés, con su fecha de vencimiento.", module: "finance" },
  { term: "Portal del cliente", plain: "La parte de AGENCYOS que ve tu cliente con su usuario: sus proyectos, presupuestos, entregas y archivos." },
  { term: "Presupuesto aceptado", plain: "El cliente lo firmó desde su enlace o su portal. Queda la constancia con fecha y firma.", module: "quotes" },
  { term: "Próximo paso", plain: "La siguiente acción concreta de un proyecto. Es lo que aparece en Hoy.", module: "projects" },
  {
    term: "Verificación en dos pasos (2FA)",
    plain: "Además de la contraseña, un código de tu celular para entrar. Protege tu cuenta aunque alguien sepa tu clave.",
  },
  {
    term: "Versión",
    plain: "Cada vez que cambiás un presupuesto ya enviado se guarda una versión nueva; las anteriores quedan de registro.",
    module: "quotes",
  },
  { term: "Webhook", plain: "Un aviso automático que otra aplicación le manda a AGENCYOS (o al revés) cuando pasa algo.", module: "automations" },
  { term: "Dominio y hosting", plain: "El dominio es la dirección del sitio (tunegocio.com); el hosting, la computadora donde vive.", module: "assets" },
  { term: "SSL", plain: "El candadito del navegador: el sitio viaja cifrado. Se vence y hay que renovarlo.", module: "assets" },
  { term: "SEO", plain: "Lo que hace que un sitio aparezca en Google cuando alguien busca.", module: "seo" },
  { term: "Brecha (del dólar)", plain: "Cuánto más caro está un dólar (blue, MEP) que el oficial, en porcentaje.", module: "fx" },
  {
    term: "MEP y CCL",
    plain: "Dólares que se consiguen comprando y vendiendo bonos o acciones. Son legales y se operan desde un banco o un bróker.",
    module: "fx",
  },
  { term: "Operar en papel", plain: "Practicar compras y ventas con plata imaginaria, para aprender sin arriesgar.", module: "trading" },
  {
    term: "Prueba con datos del pasado (backtest)",
    plain: "Ver cómo le habría ido a una estrategia si la hubieras usado antes. No garantiza que funcione en el futuro.",
    module: "trading",
  },
  {
    term: "Caída máxima (drawdown)",
    plain: "Lo máximo que bajó una cartera o estrategia desde su mejor momento. Mide cuánto duele lo peor.",
    module: "trading",
  },
];

/** Preguntas frecuentes, con respuestas honestas. */
export const FAQ: { q: string; a: string }[] = [
  {
    q: "¿Se pierde algo si apago una sección?",
    a: "No. Desaparece del menú y deja de avisarte, pero los datos quedan. Si la volvés a prender, está todo como lo dejaste.",
  },
  {
    q: "¿Qué ve mi cliente?",
    a: "Solo su portal: sus proyectos, presupuestos, entregas y archivos. Nunca ve tus números, otros clientes ni lo personal.",
  },
  {
    q: "¿Qué ve alguien de mi equipo?",
    a: "Un colaborador ve los proyectos y tareas que le asignás. No ve finanzas, presupuestos ni lo personal, salvo que le des ese permiso en un proyecto.",
  },
  {
    q: "Borré algo sin querer, ¿se puede recuperar?",
    a: "Sí: tocá «Deshacer» en el aviso, o entrá a la Papelera y restauralo. Lo borrado se guarda 30 días.",
  },
  {
    q: "¿La IA hace cosas sola?",
    a: "Propone y prepara. Mandar algo a un cliente, mover plata o borrar datos siempre espera tu aprobación. Y sin una clave de IA conectada, no hay agentes.",
  },
  {
    q: "¿Dónde están mis datos?",
    a: "En el servidor donde está instalado tu AGENCYOS, con una copia de seguridad cifrada cada noche. Podés exportar todo cuando quieras.",
  },
  {
    q: "¿Funciona en el celular?",
    a: "Sí. Se instala como una app desde el navegador y está pensado primero para el celular. Sin señal podés seguir capturando.",
  },
  {
    q: "¿Opera dinero real en inversiones o trading?",
    a: "No. Ordena, analiza y te deja practicar en papel. No compra ni vende nada por vos.",
  },
  {
    q: "¿Puedo manejar más de un negocio?",
    a: "Sí: cada negocio puede tener su propio espacio de trabajo y cambiás entre ellos desde el selector de arriba.",
  },
  {
    q: "No encuentro una sección.",
    a: "Puede estar apagada: revisá Configuración → Módulos. También podés buscarla con Ctrl/⌘ K o en el Mapa.",
  },
];

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** ¿El texto responde a la búsqueda? Todas las palabras tienen que aparecer (sin importar tildes ni mayúsculas). */
export function helpMatches(q: string, ...texts: (string | undefined)[]) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = norm(texts.filter(Boolean).join(" "));
  return words.every((w) => hay.includes(w));
}

/** Ítem del menú que corresponde a una ruta (el de prefijo más largo). */
export function navKeyForPath<T extends { key: string; href: string; match?: string }>(path: string, nav: T[]): T | undefined {
  const base = (n: T) => n.match ?? n.href;
  return nav.filter((n) => path === base(n) || path.startsWith(`${base(n)}/`)).sort((a, b) => base(b).length - base(a).length)[0];
}

/** Ayuda de una pantalla fuera del menú (prefijo más largo). */
export function pageHelpForPath(path: string) {
  return PAGE_HELP.filter((p) => path === p.prefix || path.startsWith(`${p.prefix}/`)).sort((a, b) => b.prefix.length - a.prefix.length)[0];
}
