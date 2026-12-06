/**
 * Comité de inversión (docs/20 §4): seis miradas independientes sobre un activo y un coordinador que junta los votos,
 * marca desacuerdos y arma el informe (tesis, a favor, en contra, riesgos, escenarios, información faltante y conclusión).
 * Puro y determinista: los datos se los pasa el módulo. Nunca recomienda operar: el informe lo dice.
 */

export type Vote = "a_favor" | "neutral" | "en_contra" | "sin_datos";
export const VOTE_LABEL: Record<Vote, string> = { a_favor: "A favor", neutral: "Neutral", en_contra: "En contra", sin_datos: "Sin datos" };

export type MemberKey = "fundamental" | "tecnico" | "cuantitativo" | "macro" | "riesgo" | "cartera";
export const MEMBER_LABEL: Record<MemberKey, string> = {
  fundamental: "Analista fundamental",
  tecnico: "Analista técnico",
  cuantitativo: "Analista cuantitativo",
  macro: "Analista macro",
  riesgo: "Especialista en riesgos",
  cartera: "Portfolio Manager",
};

export type MemberOpinion = {
  key: MemberKey;
  vote: Vote;
  /** 0–100: cuánto pesa su voto (según la calidad de los datos). */
  confidence: number;
  summary: string;
  favor: string[];
  against: string[];
  missing: string[];
};

export type CommitteeInput = {
  symbol: string;
  name: string | null;
  kind: string;
  currency: string;
  last: number | null;
  /** Cierres diarios (los más viejos primero). */
  closes: number[];
  mood: "up_strong" | "up" | "flat" | "down" | "down_strong" | "unknown";
  technical: { happening: string[]; pros: string[]; cons: string[] };
  crypto?: { rank: number | null; athDrawdown: number | null; supplyRatio: number | null } | null;
  /** Termómetro del mercado de referencia (0 miedo extremo – 100 codicia extrema) y su lectura. */
  thermo?: { score: number | null; reading: string; market: string } | null;
  benchTrend?: { label: string; d90: number | null } | null;
  /** Para lo que cotiza en pesos: cómo vino el dólar MEP en 30 días (fracción). */
  mep30?: number | null;
  portfolio: {
    totalUsd: number;
    /** Peso actual de este activo (%) si ya lo tenés. */
    weight: number | null;
    /** Peso del mismo tipo de activo en tu cartera (%) y tu objetivo para ese tipo, si lo definiste. */
    kindWeight: number | null;
    kindTarget: number | null;
    holdings: number;
  };
  rules: { riskPct: number; maxPositionPct: number };
  /** Piso técnico (soporte) para calcular un stop de referencia. */
  support: number | null;
};

export type Scenario = { key: "malo" | "tipico" | "bueno"; label: string; pct: number; text: string };

export type CommitteeReport = {
  symbol: string;
  name: string | null;
  verdict: "favorable" | "neutral" | "desfavorable";
  score: number;
  members: MemberOpinion[];
  disagreements: { a: MemberKey; b: MemberKey; text: string }[];
  thesis: string;
  favor: string[];
  against: string[];
  risks: string[];
  scenarios: Scenario[];
  sizing: { maxUsd: number | null; stop: number | null; riskUsd: number | null; units: number | null; text: string } | null;
  missing: string[];
  conclusion: string;
  stats: { cagr: number | null; vol: number | null; sharpe: number | null; maxDd: number | null; upMonths: number | null; days: number };
};

const pct = (x: number, d = 0) => {
  const r = Number((x * 100).toFixed(d)) || 0; // sin «−0 %» cuando redondea a cero
  return `${r > 0 ? "+" : r < 0 ? "−" : ""}${Math.abs(r).toLocaleString("es-AR", { maximumFractionDigits: d })} %`;
};
const pctAbs = (x: number, d = 0) => `${Math.abs(x * 100).toLocaleString("es-AR", { maximumFractionDigits: d })} %`;

/** Estadísticas simples de la serie (sin suponer que el pasado se repite). */
export function seriesStats(closes: number[]) {
  const c = closes.filter((x) => Number.isFinite(x) && x > 0);
  if (c.length < 60) return { cagr: null, vol: null, sharpe: null, maxDd: null, upMonths: null, days: c.length };
  const rets: number[] = [];
  for (let i = 1; i < c.length; i++) rets.push(Math.log((c[i] as number) / (c[i - 1] as number)));
  const mean = rets.reduce((s, r) => s + r, 0) / rets.length;
  const sd = Math.sqrt(rets.reduce((s, r) => s + (r - mean) ** 2, 0) / Math.max(1, rets.length - 1));
  const vol = sd * Math.sqrt(252);
  const years = rets.length / 252;
  const cagr = ((c.at(-1) as number) / (c[0] as number)) ** (1 / years) - 1;
  let peak = c[0] as number;
  let maxDd = 0;
  for (const x of c) {
    peak = Math.max(peak, x);
    maxDd = Math.min(maxDd, x / peak - 1);
  }
  let up = 0;
  let months = 0;
  for (let i = 21; i < c.length; i += 21) {
    months++;
    if ((c[i] as number) > (c[i - 21] as number)) up++;
  }
  return { cagr, vol, sharpe: vol > 0 ? (mean * 252 - 0.03) / vol : null, maxDd, upMonths: months ? up / months : null, days: c.length };
}

function fundamental(i: CommitteeInput): MemberOpinion {
  if (i.kind === "crypto" && i.crypto) {
    const favor: string[] = [];
    const against: string[] = [];
    if (i.crypto.rank !== null && i.crypto.rank <= 20) favor.push(`Está entre las 20 más grandes por capitalización (puesto ${i.crypto.rank}).`);
    if (i.crypto.rank !== null && i.crypto.rank > 200)
      against.push(`Es chica (puesto ${i.crypto.rank} por capitalización): más riesgo de liquidez y de proyecto.`);
    if (i.crypto.supplyRatio !== null && i.crypto.supplyRatio < 0.6)
      against.push(`Solo circula el ${pctAbs(i.crypto.supplyRatio)} de la oferta total: futuras emisiones pueden presionar el precio.`);
    if (i.crypto.athDrawdown !== null && i.crypto.athDrawdown < -0.8) against.push(`Está ${pctAbs(i.crypto.athDrawdown)} abajo de su máximo histórico.`);
    const vote: Vote = against.length > favor.length ? "en_contra" : favor.length > against.length ? "a_favor" : "neutral";
    return {
      key: "fundamental",
      vote,
      confidence: 40,
      summary: "Miró el tamaño del proyecto y su oferta en circulación (no hay balances en cripto).",
      favor,
      against,
      missing: ["Uso real de la red, auditorías del código y distribución de las billeteras"],
    };
  }
  return {
    key: "fundamental",
    vote: "sin_datos",
    confidence: 0,
    summary: "No opina: no hay una fuente gratuita conectada de balances, ganancias, deuda ni valuación.",
    favor: [],
    against: [],
    missing: ["Balances y resultados (ventas, ganancias, deuda, flujo de caja) y valuación (P/E, EV/EBITDA)"],
  };
}

function technical(i: CommitteeInput): MemberOpinion {
  const map: Record<CommitteeInput["mood"], [Vote, number, string]> = {
    up_strong: ["a_favor", 80, "Tendencia alcista firme: el precio está arriba de sus medias de 50 y 200 días y suben."],
    up: ["a_favor", 60, "Tendencia alcista: arriba de la media de 200 días."],
    flat: ["neutral", 50, "Sin tendencia clara: se mueve de costado."],
    down: ["en_contra", 60, "Tendencia bajista: abajo de la media de 200 días."],
    down_strong: ["en_contra", 80, "Tendencia bajista firme: abajo de sus medias y bajando."],
    unknown: ["sin_datos", 0, "No hay historia suficiente para leer la tendencia."],
  };
  const [vote, confidence, summary] = map[i.mood];
  return {
    key: "tecnico",
    vote,
    confidence,
    summary,
    favor: i.technical.pros.slice(0, 4),
    against: i.technical.cons.slice(0, 4),
    missing: i.mood === "unknown" ? ["Al menos 200 ruedas de precios"] : [],
  };
}

function quant(s: ReturnType<typeof seriesStats>): MemberOpinion {
  if (s.sharpe === null || s.vol === null || s.cagr === null || s.maxDd === null)
    return {
      key: "cuantitativo",
      vote: "sin_datos",
      confidence: 0,
      summary: "Hay menos de 60 ruedas: no alcanza para medir rendimiento contra riesgo.",
      favor: [],
      against: [],
      missing: ["Historia de precios más larga"],
    };
  const favor: string[] = [];
  const against: string[] = [];
  if (s.sharpe > 0.8) favor.push(`Buen rendimiento por unidad de riesgo (Sharpe ${s.sharpe.toFixed(2)}) en el período medido.`);
  if (s.sharpe < 0) against.push(`Rindió menos que una tasa sin riesgo del 3 % (Sharpe ${s.sharpe.toFixed(2)}).`);
  if (s.upMonths !== null && s.upMonths >= 0.6) favor.push(`Subió en el ${pctAbs(s.upMonths)} de los meses.`);
  if (s.upMonths !== null && s.upMonths <= 0.4) against.push(`Subió solo en el ${pctAbs(s.upMonths)} de los meses.`);
  if (s.maxDd < -0.4) against.push(`Llegó a caer ${pctAbs(s.maxDd)} desde un pico en el período.`);
  const vote: Vote = s.sharpe > 0.8 ? "a_favor" : s.sharpe < 0 ? "en_contra" : "neutral";
  const months = Math.round(s.days / 21);
  return {
    key: "cuantitativo",
    vote,
    confidence: Math.min(70, 30 + months * 2),
    summary: `En ${months} meses: ${pct(s.cagr)} anual, volatilidad ${pctAbs(s.vol)}, peor caída ${pctAbs(s.maxDd)}. El pasado no garantiza el futuro.`,
    favor,
    against,
    missing: months < 24 ? ["Más de 2 años de historia para probar estrategias con datos que no vio (Estrategias)"] : [],
  };
}

function macro(i: CommitteeInput): MemberOpinion {
  const favor: string[] = [];
  const against: string[] = [];
  let votes = 0;
  if (i.benchTrend?.d90 != null) {
    if (i.benchTrend.d90 > 0.03) {
      favor.push(`Su mercado (${i.benchTrend.label}) viene subiendo: ${pct(i.benchTrend.d90)} en 3 meses.`);
      votes++;
    } else if (i.benchTrend.d90 < -0.05) {
      against.push(`Su mercado (${i.benchTrend.label}) viene bajando: ${pct(i.benchTrend.d90)} en 3 meses.`);
      votes--;
    }
  }
  if (i.thermo?.score != null) {
    if (i.thermo.score >= 75) {
      against.push(`El termómetro de ${i.thermo.market} marca codicia (${Math.round(i.thermo.score)}): históricamente es momento de prudencia.`);
      votes--;
    } else if (i.thermo.score <= 25)
      favor.push(`El termómetro de ${i.thermo.market} marca miedo (${Math.round(i.thermo.score)}): suele haber precios más bajos, con más riesgo.`);
  }
  if (i.currency === "ARS" && i.mep30 != null && Math.abs(i.mep30) >= 0.03)
    (i.mep30 > 0 ? favor : against).push(
      `El dólar MEP se movió ${pct(i.mep30, 1)} en 30 días: ${i.mep30 > 0 ? "lo que cotiza en pesos suele acompañar la suba" : "en pesos puede verse una baja que en dólares no es tal"}.`,
    );
  const hasData = i.benchTrend?.d90 != null || i.thermo?.score != null;
  return {
    key: "macro",
    vote: !hasData ? "sin_datos" : votes > 0 ? "a_favor" : votes < 0 ? "en_contra" : "neutral",
    confidence: hasData ? 45 : 0,
    summary: hasData
      ? "Miró la tendencia de su mercado, el termómetro de miedo y codicia y, si cotiza en pesos, el dólar."
      : "No hay datos del mercado de referencia todavía.",
    favor,
    against,
    missing: ["Calendario de tasas de la Fed y del BCRA y datos de inflación del próximo mes (no hay fuente conectada)"],
  };
}

function risk(i: CommitteeInput, s: ReturnType<typeof seriesStats>): MemberOpinion {
  if (s.vol === null || s.maxDd === null)
    return { key: "riesgo", vote: "sin_datos", confidence: 0, summary: "Sin historia suficiente para medir el riesgo.", favor: [], against: [], missing: [] };
  const favor: string[] = [];
  const against: string[] = [];
  if (s.vol > 0.6) against.push(`Muy volátil: se mueve ${pctAbs(s.vol)} por año. Un tamaño chico limita el daño.`);
  else if (s.vol < 0.2) favor.push(`Poco volátil (${pctAbs(s.vol)} anual).`);
  if (s.maxDd < -0.5) against.push(`Caídas profundas: llegó a perder ${pctAbs(s.maxDd)}. ¿Lo aguantarías sin vender?`);
  const vote: Vote = s.vol > 0.6 && s.maxDd < -0.5 ? "en_contra" : s.vol < 0.2 && s.maxDd > -0.2 ? "a_favor" : "neutral";
  return {
    key: "riesgo",
    vote,
    confidence: 60,
    summary: `Volatilidad ${pctAbs(s.vol)} anual y peor caída ${pctAbs(s.maxDd)}. Con tus reglas (${i.rules.riskPct} % por operación) define el tamaño máximo.`,
    favor,
    against,
    missing: [],
  };
}

function portfolio(i: CommitteeInput): MemberOpinion {
  const p = i.portfolio;
  const favor: string[] = [];
  const against: string[] = [];
  if (p.weight !== null && p.weight > i.rules.maxPositionPct)
    against.push(`Ya pesa ${p.weight.toFixed(0)} % de tu cartera, más que tu tope de ${i.rules.maxPositionPct} % por posición.`);
  if (p.kindWeight !== null && p.kindTarget !== null) {
    if (p.kindWeight > p.kindTarget + 5) against.push(`Ese tipo de activo ya está ${(p.kindWeight - p.kindTarget).toFixed(0)} puntos arriba de tu objetivo.`);
    else if (p.kindWeight < p.kindTarget - 5)
      favor.push(`Ese tipo de activo está ${(p.kindTarget - p.kindWeight).toFixed(0)} puntos abajo de tu objetivo: sumaría para rebalancear.`);
  } else if (p.kindWeight !== null && p.kindWeight > 60)
    against.push(`Ese tipo de activo ya es el ${p.kindWeight.toFixed(0)} % de tu cartera: concentra el riesgo.`);
  if (p.holdings > 0 && p.holdings < 5 && p.weight === null) favor.push("Tenés pocas posiciones: uno más diversifica.");
  const vote: Vote = against.length ? "en_contra" : favor.length ? "a_favor" : "neutral";
  return {
    key: "cartera",
    vote,
    confidence: p.totalUsd > 0 ? 55 : 20,
    summary:
      p.totalUsd > 0
        ? "Miró cuánto pesaría en tu cartera, tu tope por posición y tu objetivo por tipo de activo."
        : "Todavía no tenés cartera cargada: opina solo por diversificación.",
    favor,
    against,
    missing: p.totalUsd > 0 ? [] : ["Tu cartera cargada en Inversiones"],
  };
}

const VALUE: Record<Vote, number> = { a_favor: 1, neutral: 0, en_contra: -1, sin_datos: 0 };

/** Escenarios a 12 meses solo con la volatilidad (sin suponer tendencia): caso malo (1 de 10), típico y bueno (1 de 10). */
export function scenarios(vol: number | null): Scenario[] {
  if (vol === null) return [];
  const z = 1.2816;
  const mu = -0.5 * vol * vol;
  const malo = Math.exp(mu - z * vol) - 1;
  const tipico = Math.exp(mu) - 1;
  const bueno = Math.exp(mu + z * vol) - 1;
  return [
    { key: "malo", label: "Caso malo (1 de cada 10)", pct: malo, text: `Podría valer ${pct(malo)} en un año.` },
    { key: "tipico", label: "Caso típico", pct: tipico, text: "Sin suponer que sube o baja: la mitad de los caminos terminan arriba y la mitad abajo." },
    { key: "bueno", label: "Caso bueno (1 de cada 10)", pct: bueno, text: `Podría valer ${pct(bueno)} en un año.` },
  ];
}

export function runCommittee(i: CommitteeInput): CommitteeReport {
  const s = seriesStats(i.closes);
  const members = [fundamental(i), technical(i), quant(s), macro(i), risk(i, s), portfolio(i)];
  const voting = members.filter((m) => m.vote !== "sin_datos");
  const weight = voting.reduce((a, m) => a + m.confidence, 0);
  const raw = weight > 0 ? voting.reduce((a, m) => a + VALUE[m.vote] * m.confidence, 0) / weight : 0;
  const score = Math.round(50 + raw * 50);
  const verdict: CommitteeReport["verdict"] = voting.length < 2 ? "neutral" : score >= 60 ? "favorable" : score <= 40 ? "desfavorable" : "neutral";

  const disagreements: CommitteeReport["disagreements"] = [];
  for (const a of members)
    for (const b of members)
      if (a.key < b.key && ((a.vote === "a_favor" && b.vote === "en_contra") || (a.vote === "en_contra" && b.vote === "a_favor"))) {
        const pro = a.vote === "a_favor" ? a : b;
        const con = a.vote === "a_favor" ? b : a;
        disagreements.push({
          a: pro.key,
          b: con.key,
          text: `${MEMBER_LABEL[pro.key]} está a favor (${pro.favor[0] ?? pro.summary}) y ${MEMBER_LABEL[con.key].toLowerCase()} en contra (${con.against[0] ?? con.summary}).`,
        });
      }

  const favor = [...new Set(members.flatMap((m) => m.favor))];
  const against = [...new Set(members.flatMap((m) => m.against))];
  const missing = [...new Set(members.flatMap((m) => m.missing))];
  const risks = [
    ...new Set([
      ...(members.find((m) => m.key === "riesgo")?.against ?? []),
      ...i.technical.cons.slice(0, 2),
      ...(members.find((m) => m.key === "cartera")?.against ?? []),
    ]),
  ];

  // Tamaño con tus reglas: arriesgar riskPct de la cartera hasta el piso técnico, con tope maxPositionPct.
  let sizing: CommitteeReport["sizing"] = null;
  if (i.portfolio.totalUsd > 0 && i.last) {
    const maxUsd = (i.portfolio.totalUsd * i.rules.maxPositionPct) / 100;
    const riskUsd = (i.portfolio.totalUsd * i.rules.riskPct) / 100;
    const stop = i.support && i.support < i.last ? i.support : s.vol ? i.last * (1 - Math.min(0.25, 2 * (s.vol / Math.sqrt(12)))) : null;
    const perUnit = stop ? i.last - stop : null;
    const units = perUnit && perUnit > 0 ? riskUsd / perUnit : null;
    const posUsd = units !== null ? Math.min(units * i.last, maxUsd) : null;
    sizing = {
      maxUsd: posUsd,
      stop,
      riskUsd,
      units: posUsd !== null ? posUsd / i.last : null,
      text:
        stop && posUsd !== null
          ? `Si comprás, con un stop de referencia en ${stop.toLocaleString("es-AR", { maximumFractionDigits: 2 })} (${i.support && i.support < i.last ? "el piso técnico" : "dos desvíos mensuales"}), arriesgarías US$ ${Math.round(riskUsd).toLocaleString("es-AR")} (${i.rules.riskPct} % de tu cartera) con una posición de hasta US$ ${Math.round(posUsd).toLocaleString("es-AR")}${posUsd >= maxUsd - 1 ? ` (tu tope de ${i.rules.maxPositionPct} %)` : ""}. Valores en la moneda del activo si no es en dólares.`
          : "No hay un piso claro para calcular el tamaño: definí tu stop antes de entrar.",
    };
  }

  const top = (xs: string[]) => xs.slice(0, 2).join(" ");
  const thesis =
    verdict === "favorable"
      ? `A favor por mayoría: ${top(favor) || "la mayoría de las miradas ven más a favor que en contra."}`
      : verdict === "desfavorable"
        ? `En contra por mayoría: ${top(against) || "la mayoría de las miradas ven más en contra que a favor."}`
        : favor.length && against.length
          ? "No hay una tesis clara: los argumentos a favor y en contra se compensan."
          : "No hay suficiente información para una tesis.";
  const conclusion =
    verdict === "favorable"
      ? `El comité ve más motivos a favor que en contra (${score}/100). Si decidís entrar, respetá el tamaño y el stop de tus reglas y revisá la tesis en una fecha fija.`
      : verdict === "desfavorable"
        ? `El comité ve más motivos en contra (${score}/100). Si igual te interesa, esperá a que cambie lo que hoy pesa en contra o seguilo en tu lista.`
        : `El comité no llega a una mayoría (${score}/100). Falta información o las miradas se compensan: conviene esperar o completar lo que falta.`;

  return {
    symbol: i.symbol,
    name: i.name,
    verdict,
    score,
    members,
    disagreements,
    thesis,
    favor,
    against,
    risks,
    scenarios: scenarios(s.vol),
    sizing,
    missing,
    conclusion: `${conclusion} Ningún agente compra ni vende: la decisión y la operación son tuyas.`,
    stats: s,
  };
}

export const COMMITTEE_VERDICT_LABEL: Record<CommitteeReport["verdict"], string> = {
  favorable: "Favorable",
  neutral: "Sin mayoría",
  desfavorable: "Desfavorable",
};
