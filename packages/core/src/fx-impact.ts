/**
 * Qué se ve afectado si el dólar sube o baja, para alguien que vive en Argentina.
 * El efecto («good», «bad», «mixed») es desde el punto de vista de quien se indica en `who`
 * (por defecto: alguien que cobra y gasta en pesos). Contenido educativo, no recomendación.
 */

export const IMPACT_AREAS = ["bolsillo", "productos", "servicios", "sectores", "ahorro"] as const;
export type ImpactArea = (typeof IMPACT_AREAS)[number];
export const IMPACT_AREA_LABEL: Record<ImpactArea, string> = {
  bolsillo: "Tu bolsillo",
  productos: "Productos",
  servicios: "Servicios",
  sectores: "Quién gana y quién pierde",
  ahorro: "Ahorro e inversiones",
};

export type ImpactEffect = "good" | "bad" | "mixed";
/** Rasgos de tu exposición que hacen que un ítem «te toque» (se calculan con tus datos). */
export type ExposureTag = "savings_usd" | "invest" | "costs_usd" | "income_usd" | "debt_usd" | "subs_usd";

export type FxImpact = {
  key: string;
  area: ImpactArea;
  title: string;
  /** Nombre del ícono de Lucide (se resuelve en la UI). */
  icon: string;
  /** 1 = poco, 3 = mucho. */
  sensitivity: 1 | 2 | 3;
  speed: "inmediato" | "semanas" | "meses";
  who?: string;
  up: { effect: ImpactEffect; text: string };
  down: { effect: ImpactEffect; text: string };
  tip: string;
  tags?: ExposureTag[];
};

export const SPEED_LABEL: Record<FxImpact["speed"], string> = { inmediato: "Al instante", semanas: "En semanas", meses: "En meses" };

export const FX_IMPACTS: FxImpact[] = [
  // --- Tu bolsillo ---
  {
    key: "sueldos",
    area: "bolsillo",
    title: "Sueldo y jubilación en pesos",
    icon: "Wallet",
    sensitivity: 3,
    speed: "semanas",
    up: {
      effect: "bad",
      text: "Tu sueldo vale menos dólares al instante y, en unos meses, alcanza para menos cosas: la suba pasa a los precios antes que a los sueldos.",
    },
    down: { effect: "good", text: "Tu sueldo rinde más en dólares: viajar, la tecnología y lo importado quedan más al alcance." },
    tip: "Si cobrás en pesos y el dólar sube fuerte, priorizá lo importante antes de que se actualicen los precios.",
  },
  {
    key: "inflacion",
    area: "bolsillo",
    title: "Precios en general (inflación)",
    icon: "ShoppingCart",
    sensitivity: 3,
    speed: "semanas",
    up: {
      effect: "bad",
      text: "Parte de la suba se traslada a los precios («traslado» o pass-through): primero lo importado y lo que se exporta, después el resto. Cuanto más grande y rápida la suba, más se traslada.",
    },
    down: { effect: "good", text: "Ayuda a que baje la inflación: insumos, alimentos exportables y productos importados cuestan menos pesos." },
    tip: "Las listas suben rápido y bajan lento: si el dólar baja, comparar precios rinde más que nunca.",
  },
  {
    key: "alquiler",
    area: "bolsillo",
    title: "Alquiler",
    icon: "House",
    sensitivity: 2,
    speed: "meses",
    who: "Si alquilás",
    up: {
      effect: "bad",
      text: "Si tu alquiler está en dólares, te cuesta más pesos desde el mes siguiente. Si está en pesos y ajusta por inflación, lo sentís en los próximos ajustes.",
    },
    down: { effect: "good", text: "Un alquiler en dólares te cuesta menos pesos; uno en pesos ajusta menos en los próximos meses." },
    tip: "Si tu alquiler está en dólares, ir comprando los dólares de cada mes con tiempo te saca el riesgo de una suba.",
  },
  {
    key: "deudas_usd",
    area: "bolsillo",
    title: "Deudas y cuotas en dólares",
    icon: "Landmark",
    sensitivity: 3,
    speed: "inmediato",
    who: "Si debés en dólares (préstamo, auto, propiedad, saldo de tarjeta)",
    up: { effect: "bad", text: "Necesitás más pesos para pagar lo mismo." },
    down: { effect: "good", text: "Necesitás menos pesos: buen momento para adelantar o cancelar." },
    tip: "Cubrí la deuda comprando dólares de a poco hasta cada vencimiento.",
    tags: ["debt_usd"],
  },
  {
    key: "uva",
    area: "bolsillo",
    title: "Créditos UVA (hipotecarios y personales)",
    icon: "KeyRound",
    sensitivity: 2,
    speed: "meses",
    who: "Si tenés un crédito UVA",
    up: { effect: "bad", text: "La cuota ajusta por inflación: si la suba del dólar pasa a precios, en unos meses la cuota sube." },
    down: { effect: "good", text: "Menos inflación, cuotas que suben más despacio." },
    tip: "Compará siempre la cuota contra tu sueldo, no contra el dólar.",
  },
  // --- Productos ---
  {
    key: "tecnologia",
    area: "productos",
    title: "Celulares, computadoras y electrónica",
    icon: "Smartphone",
    sensitivity: 3,
    speed: "inmediato",
    up: { effect: "bad", text: "Tienen precio en dólares aunque se paguen en pesos: suben casi enseguida." },
    down: { effect: "good", text: "Se abaratan, aunque las listas tardan más en bajar que en subir." },
    tip: "Si pensás comprar y esperás una suba, conviene adelantar; si baja, esperá a que se actualicen las listas.",
  },
  {
    key: "autos",
    area: "productos",
    title: "Autos 0 km y usados",
    icon: "Car",
    sensitivity: 3,
    speed: "semanas",
    up: { effect: "bad", text: "Se valúan en dólares: cuestan más pesos. El que vende un usado recibe más pesos." },
    down: { effect: "good", text: "Cuestan menos pesos; el que vende recibe menos." },
    tip: "Comparalos siempre en dólares para saber si de verdad están caros o baratos.",
  },
  {
    key: "combustible",
    area: "productos",
    title: "Nafta y gasoil",
    icon: "Fuel",
    sensitivity: 2,
    speed: "semanas",
    up: {
      effect: "bad",
      text: "El petróleo tiene precio internacional en dólares: los aumentos llegan en semanas y encarecen fletes y casi todo lo que se transporta.",
    },
    down: { effect: "good", text: "Le saca presión a los aumentos, aunque las petroleras suelen bajar poco y lento." },
    tip: "El combustible arrastra al resto de los precios por el transporte.",
  },
  {
    key: "alimentos",
    area: "productos",
    title: "Alimentos que se exportan (carne, pan, harina, aceite, lácteos)",
    icon: "Wheat",
    sensitivity: 2,
    speed: "semanas",
    up: { effect: "bad", text: "Su precio acá sigue al de exportación: si el dólar sube, conviene más vender afuera y suben en el mercado interno." },
    down: { effect: "good", text: "Exportar rinde menos pesos y los precios internos se calman." },
    tip: "Lo fresco y local (verduras de estación) depende menos del dólar.",
  },
  {
    key: "medicamentos",
    area: "productos",
    title: "Medicamentos",
    icon: "Pill",
    sensitivity: 2,
    speed: "semanas",
    up: { effect: "bad", text: "Muchos usan principios activos importados: los laboratorios actualizan listas en semanas." },
    down: { effect: "good", text: "Las listas suben menos." },
    tip: "En los tratamientos largos, comprar con tiempo cuando se espera una suba ayuda.",
  },
  {
    key: "hogar",
    area: "productos",
    title: "Electrodomésticos, muebles y ropa",
    icon: "Sofa",
    sensitivity: 2,
    speed: "semanas",
    up: { effect: "bad", text: "Tienen piezas, telas o insumos importados: suben en semanas." },
    down: { effect: "good", text: "Se abaratan y aparecen más ofertas y cuotas." },
    tip: "Las cuotas sin interés rinden más cuando el dólar y la inflación suben: pagás con pesos que valen menos.",
  },
  {
    key: "propiedades",
    area: "productos",
    title: "Propiedades",
    icon: "Building2",
    sensitivity: 2,
    speed: "meses",
    up: { effect: "mixed", text: "Se venden en dólares: en dólares no cambian, pero si ahorrás en pesos se alejan." },
    down: { effect: "mixed", text: "Con pesos se acercan; el que vende y necesita pesos recibe menos." },
    tip: "Mirá el precio del metro cuadrado en dólares y cuántos sueldos hacen falta, no solo el número en pesos.",
  },
  {
    key: "construccion",
    area: "productos",
    title: "Materiales y costo de construir",
    icon: "HardHat",
    sensitivity: 2,
    speed: "semanas",
    up: {
      effect: "mixed",
      text: "Hierro, aluminio y lo importado suben en pesos; la mano de obra (en pesos) se abarata en dólares: construir suele costar menos dólares.",
    },
    down: { effect: "mixed", text: "Construir sale más caro medido en dólares, aunque los materiales importados bajan." },
    tip: "Si construís con dólares ahorrados, las subas del dólar te convienen.",
  },
  // --- Servicios ---
  {
    key: "suscripciones",
    area: "servicios",
    title: "Suscripciones digitales (Netflix, Spotify, apps, IA)",
    icon: "Tv",
    sensitivity: 3,
    speed: "inmediato",
    up: { effect: "bad", text: "Se cobran al dólar tarjeta: el aumento llega en el próximo resumen." },
    down: { effect: "good", text: "Te cuestan menos pesos en el resumen." },
    tip: "Pagá el saldo en dólares del resumen con dólares propios y evitás las percepciones.",
    tags: ["subs_usd"],
  },
  {
    key: "herramientas_trabajo",
    area: "servicios",
    title: "Hosting, dominios, software y publicidad online",
    icon: "Server",
    sensitivity: 3,
    speed: "inmediato",
    who: "Si tu trabajo depende de herramientas en dólares (como una agencia)",
    up: { effect: "bad", text: "Tus costos en dólares suben en pesos al instante; si cobrás en pesos, se achica el margen." },
    down: { effect: "good", text: "Tus costos en dólares bajan en pesos y el margen mejora." },
    tip: "Si pagás herramientas en dólares y cobrás en pesos, ajustá los abonos por dólar o cobrá esa parte en dólares.",
    tags: ["costs_usd"],
  },
  {
    key: "viajes",
    area: "servicios",
    title: "Viajes al exterior",
    icon: "Plane",
    sensitivity: 3,
    speed: "inmediato",
    up: { effect: "bad", text: "Pasajes, hoteles y gastos afuera cuestan más pesos." },
    down: { effect: "good", text: "Viajar afuera se abarata: buen momento para comprar pasajes." },
    tip: "Comprá los dólares del viaje de a poco desde que lo planeás y pagá con débito o efectivo en dólares.",
  },
  {
    key: "turismo",
    area: "servicios",
    title: "Turismo en Argentina",
    icon: "Mountain",
    sensitivity: 2,
    speed: "meses",
    up: {
      effect: "mixed",
      text: "Viajar por el país queda más barato que irse afuera y vienen más turistas extranjeros: bueno para hoteles, gastronomía y comercios turísticos.",
    },
    down: { effect: "mixed", text: "Argentina se encarece en dólares: más argentinos viajan afuera y vienen menos extranjeros." },
    tip: "Si tenés un negocio turístico, una suba del dólar suele traer más clientes de afuera.",
  },
  {
    key: "compras_exterior",
    area: "servicios",
    title: "Compras al exterior (tiendas online y courier)",
    icon: "Package",
    sensitivity: 3,
    speed: "inmediato",
    up: { effect: "bad", text: "Se pagan al dólar tarjeta: cuestan más." },
    down: { effect: "good", text: "Se abaratan y conviene comparar con el precio local." },
    tip: "Sumá impuestos y envío antes de comparar con lo que sale acá.",
  },
  {
    key: "tarifas",
    area: "servicios",
    title: "Luz, gas, agua y transporte",
    icon: "Zap",
    sensitivity: 1,
    speed: "meses",
    up: {
      effect: "bad",
      text: "La energía se paga en buena parte en dólares: las tarifas se ajustan, aunque con meses de retraso y según lo que decida el gobierno.",
    },
    down: { effect: "good", text: "Menos presión sobre los próximos aumentos." },
    tip: "Las tarifas responden más a decisiones de gobierno que al dólar del día.",
  },
  // --- Quién gana y quién pierde ---
  {
    key: "exportadores",
    area: "sectores",
    title: "Exportadores y quien cobra en dólares",
    icon: "TrendingUp",
    sensitivity: 3,
    speed: "inmediato",
    who: "Campo, minería, energía, software, freelancers y agencias que cobran afuera",
    up: { effect: "good", text: "Cobran más pesos por cada dólar y son más competitivos." },
    down: { effect: "bad", text: "Sus dólares rinden menos acá y pierden competitividad." },
    tip: "Si cobrás en dólares, pasá a pesos solo lo que necesitás y en el canal que mejor paga.",
    tags: ["income_usd"],
  },
  {
    key: "importadores",
    area: "sectores",
    title: "Comercios que venden productos importados",
    icon: "Ship",
    sensitivity: 3,
    speed: "inmediato",
    up: { effect: "bad", text: "Reponer mercadería cuesta más: suben precios o pierden margen y venden menos." },
    down: { effect: "good", text: "Reponen más barato y pueden bajar precios." },
    tip: "En subas fuertes, muchos comercios suspenden ventas o remarcan «a valor reposición».",
  },
  {
    key: "industria",
    area: "sectores",
    title: "Industria que compite con importados (textil, calzado, juguetes)",
    icon: "Factory",
    sensitivity: 2,
    speed: "meses",
    up: { effect: "good", text: "Lo importado se encarece y vuelve a convenir lo hecho acá." },
    down: { effect: "bad", text: "Entra más importado barato y cuesta competir." },
    tip: "Un dólar barato por mucho tiempo suele traer cierres en estos rubros.",
  },
  {
    key: "estado",
    area: "sectores",
    title: "El Estado y las reservas",
    icon: "Landmark",
    sensitivity: 2,
    speed: "meses",
    up: { effect: "mixed", text: "Recauda más por retenciones e impuestos atados al dólar, pero su deuda en dólares pesa más y la inflación sube." },
    down: { effect: "mixed", text: "Ayuda a bajar la inflación, pero si el dólar está barato por mucho tiempo cuesta juntar reservas." },
    tip: "Las reservas del Banco Central son las que permiten sostener el precio del oficial.",
  },
  // --- Ahorro e inversiones ---
  {
    key: "ahorro_usd",
    area: "ahorro",
    title: "Ahorros en dólares",
    icon: "PiggyBank",
    sensitivity: 3,
    speed: "inmediato",
    up: { effect: "good", text: "Valen más pesos: te cubren de la suba." },
    down: { effect: "mixed", text: "Valen menos pesos; si los ibas a gastar acá, alcanzan para menos. En dólares no perdés nada." },
    tip: "Pensá en qué moneda vas a gastar: ahorrá en esa moneda lo que vayas a gastar en ella.",
    tags: ["savings_usd"],
  },
  {
    key: "ahorro_pesos",
    area: "ahorro",
    title: "Plazo fijo y ahorro en pesos",
    icon: "Banknote",
    sensitivity: 3,
    speed: "inmediato",
    up: { effect: "bad", text: "Si el dólar sube más que la tasa, el plazo fijo pierde contra el dólar." },
    down: { effect: "good", text: "La tasa en pesos le gana al dólar (lo que se llama «carry trade»)." },
    tip: "Compará la tasa del mes contra lo que creés que puede subir el dólar en ese mes.",
  },
  {
    key: "cedears",
    area: "ahorro",
    title: "CEDEARs y acciones de afuera",
    icon: "ChartCandlestick",
    sensitivity: 3,
    speed: "inmediato",
    up: { effect: "good", text: "Siguen al CCL: en pesos suben aunque la acción de afuera esté quieta." },
    down: { effect: "mixed", text: "En pesos bajan; en dólares, dependen de la acción." },
    tip: "Medí tus CEDEARs en dólares para saber si ganaste de verdad.",
    tags: ["invest"],
  },
  {
    key: "acciones_ar",
    area: "ahorro",
    title: "Acciones argentinas",
    icon: "ChartLine",
    sensitivity: 2,
    speed: "semanas",
    up: {
      effect: "mixed",
      text: "Las exportadoras ganan; bancos y empresas que venden en pesos pueden sufrir. Medidas en dólares, suelen caer si la suba viene de una crisis.",
    },
    down: { effect: "mixed", text: "Si la baja viene de más confianza (riesgo país en baja), suelen subir en dólares." },
    tip: "En Argentina el riesgo país mueve más a las acciones que el dólar del día.",
    tags: ["invest"],
  },
  {
    key: "bonos",
    area: "ahorro",
    title: "Bonos en dólares y atados al dólar",
    icon: "ScrollText",
    sensitivity: 2,
    speed: "inmediato",
    up: { effect: "good", text: "Pagan en dólares (o ajustan por el oficial): en pesos valen más." },
    down: { effect: "mixed", text: "En pesos valen menos; su precio en dólares depende del riesgo país." },
    tip: "Los bonos «dollar linked» te cubren de una suba del oficial sin comprar dólares.",
    tags: ["invest"],
  },
  {
    key: "stablecoins",
    area: "ahorro",
    title: "Dólares cripto (USDT, USDC)",
    icon: "Bitcoin",
    sensitivity: 2,
    speed: "inmediato",
    up: { effect: "good", text: "Siguen al dólar cripto: valen más pesos." },
    down: { effect: "mixed", text: "Valen menos pesos." },
    tip: "Algunas plataformas pagan intereses en dólares cripto: mirá quién está detrás antes de dejar plata.",
  },
];

/** Qué conviene hacer según lo que esperes del dólar (orientativo). */
export const FX_PLAYBOOK: Record<"sube" | "baja" | "nose", { title: string; points: string[] }> = {
  sube: {
    title: "Si creés que va a subir",
    points: [
      "Adelantá compras de tecnología, electrodomésticos o autos que igual ibas a hacer.",
      "Comprá de a poco los dólares que vas a necesitar (viajes, deudas, alquiler en dólares).",
      "Aprovechá cuotas sin interés: se pagan con pesos que van a valer menos.",
      "Si cobrás en pesos y pagás herramientas en dólares, ajustá tus precios o abonos.",
    ],
  },
  baja: {
    title: "Si creés que va a bajar",
    points: [
      "Postergá las compras en dólares que no sean urgentes.",
      "Los pesos que no vas a usar pueden rendir más en un plazo fijo o fondo que en dólares.",
      "Si debés en dólares, puede ser un buen momento para cancelar o adelantar.",
      "Si cobrás en dólares, pasá a pesos solo lo que necesitás.",
    ],
  },
  nose: {
    title: "Si no sabés (lo más honesto)",
    points: [
      "Nadie acierta el dólar todo el tiempo: repartí entre pesos que rinden y dólares.",
      "Comprá dólares de a poco todos los meses en vez de todo junto.",
      "Ahorrá en la moneda en la que vas a gastar: dólares para viajes y cosas en dólares, pesos para lo de todos los días.",
      "Tené un fondo de emergencia en pesos líquidos (de 3 a 6 meses de gastos).",
    ],
  },
};

/** Qué ítems te tocan con tu exposición (para destacarlos). */
export function impactTagsOf(e: {
  savingsUsd: number;
  investUsd: number;
  payableUsd: number;
  monthlyCostsUsd: number;
  monthlyIncomeUsd: number;
  subsUsd?: number;
}) {
  const tags = new Set<ExposureTag>();
  if (e.savingsUsd > 0) tags.add("savings_usd");
  if (e.investUsd > 0) tags.add("invest");
  if (e.payableUsd > 0) tags.add("debt_usd");
  if (e.monthlyCostsUsd > 0) tags.add("costs_usd");
  if ((e.subsUsd ?? 0) > 0) tags.add("subs_usd");
  if (e.monthlyIncomeUsd > 0) tags.add("income_usd");
  return tags;
}
