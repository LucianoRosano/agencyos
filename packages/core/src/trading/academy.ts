/**
 * Academia (pura): desafíos para el repaso del pasado y biblioteca de conceptos. Los desafíos se evalúan con las
 * operaciones registradas y criterios objetivos; ninguno premia solo la ganancia. Es educación, no recomendación.
 */

export type Level = "inicial" | "intermedio" | "avanzado" | "profesional";
export const LEVEL_LABEL: Record<Level, string> = { inicial: "Inicial", intermedio: "Intermedio", avanzado: "Avanzado", profesional: "Profesional" };

export type ChallengeTrade = {
  side: "long" | "short";
  openedAt: number;
  closedAt: number | null;
  pnl: number | null;
  fees: number;
  riskAmount: number | null;
  r: number | null;
  stop: number | null;
  planFollowed: boolean | null;
  mistakes: string[];
  entryReason: string | null;
};

export type Criterion = { label: string; ok: boolean; detail: string };
export type ChallengeResult = { passed: boolean; criteria: Criterion[]; summary: string };

export type Challenge = {
  key: string;
  name: string;
  level: Level;
  goal: string;
  rules: string[];
  /** Temporalidades sugeridas. */
  tfs: string[];
  evaluate: (t: ChallengeTrade[], capital: number) => ChallengeResult;
};

const closed = (t: ChallengeTrade[]) => t.filter((x) => x.closedAt != null);
const net = (t: ChallengeTrade[]) => closed(t).reduce((s, x) => s + (x.pnl ?? 0) - x.fees, 0);
const maxDdPct = (t: ChallengeTrade[], capital: number) => {
  let bal = capital;
  let peak = capital;
  let dd = 0;
  for (const x of closed(t).sort((a, b) => (a.closedAt as number) - (b.closedAt as number))) {
    bal += (x.pnl ?? 0) - x.fees;
    peak = Math.max(peak, bal);
    dd = Math.max(dd, peak > 0 ? (100 * (peak - bal)) / peak : 0);
  }
  return dd;
};
const riskPcts = (t: ChallengeTrade[], capital: number) => t.filter((x) => x.riskAmount != null).map((x) => (100 * (x.riskAmount as number)) / capital);
const result = (criteria: Criterion[]): ChallengeResult => {
  const passed = criteria.every((c) => c.ok);
  const ok = criteria.filter((c) => c.ok).length;
  return { passed, criteria, summary: passed ? "Desafío cumplido." : `Cumpliste ${ok} de ${criteria.length} criterios.` };
};
const pct = (n: number) => `${n.toFixed(2)} %`;

function evalTrades(t: ChallengeTrade[], capital: number) {
  return { n: t.length, c: closed(t), net: net(t), dd: maxDdPct(t, capital), risks: riskPcts(t, capital) };
}

export const CHALLENGES: Challenge[] = [
  {
    key: "riesgo_constante",
    name: "Riesgo constante",
    level: "inicial",
    goal: "Hacer al menos 10 operaciones con stop y arriesgando siempre entre 0,5 % y 1 % de la cuenta.",
    rules: ["Toda operación lleva stop.", "Riesgo entre 0,5 % y 1 % por operación.", "Mínimo 10 operaciones cerradas."],
    tfs: ["15m", "1h", "4h"],
    evaluate: (t, capital) => {
      const e = evalTrades(t, capital);
      const noStop = t.filter((x) => x.stop == null).length;
      const out = e.risks.filter((r) => r < 0.5 - 1e-9 || r > 1 + 1e-9).length;
      return result([
        { label: "10 operaciones cerradas", ok: e.c.length >= 10, detail: `${e.c.length} cerradas` },
        { label: "Todas con stop", ok: noStop === 0 && t.length > 0, detail: noStop ? `${noStop} sin stop` : "Todas con stop" },
        { label: "Riesgo entre 0,5 % y 1 %", ok: out === 0 && e.risks.length > 0, detail: out ? `${out} fuera de rango` : "Todas en rango" },
      ]);
    },
  },
  {
    key: "sesion_sin_exceso",
    name: "Una sesión sin pasarse",
    level: "inicial",
    goal: "Operar una sesión completa (100 velas o más) sin superar 3 operaciones ni 3 % de drawdown.",
    rules: ["Máximo 3 operaciones.", "Drawdown máximo 3 %.", "Avanzar al menos 100 velas."],
    tfs: ["5m", "15m"],
    evaluate: (t, capital) => {
      const e = evalTrades(t, capital);
      return result([
        { label: "Como máximo 3 operaciones", ok: e.n <= 3 && e.n >= 1, detail: `${e.n} operaciones` },
        { label: "Drawdown menor a 3 %", ok: e.dd < 3, detail: `Drawdown ${pct(e.dd)}` },
      ]);
    },
  },
  {
    key: "plan_escrito",
    name: "Plan antes de entrar",
    level: "inicial",
    goal: "Escribir el motivo de entrada en cada operación y marcar si se respetó el plan (al menos 8 operaciones).",
    rules: ["Cada operación con motivo escrito.", "Cada operación con «respeté el plan» marcado.", "Mínimo 8 operaciones."],
    tfs: ["1h", "4h", "1D"],
    evaluate: (t) => {
      const noReason = t.filter((x) => !x.entryReason || x.entryReason.length < 10).length;
      const noPlan = t.filter((x) => x.planFollowed == null).length;
      return result([
        { label: "8 operaciones", ok: t.length >= 8, detail: `${t.length}` },
        { label: "Motivo escrito en todas", ok: noReason === 0 && t.length > 0, detail: noReason ? `${noReason} sin motivo` : "Todas" },
        { label: "Plan marcado en todas", ok: noPlan === 0 && t.length > 0, detail: noPlan ? `${noPlan} sin marcar` : "Todas" },
      ]);
    },
  },
  {
    key: "drawdown_controlado",
    name: "Drawdown controlado",
    level: "intermedio",
    goal: "Completar 20 operaciones manteniendo el drawdown por debajo de 5 % y sin errores de «moví el stop».",
    rules: ["20 operaciones cerradas.", "Drawdown máximo 5 %.", "No alejar el stop."],
    tfs: ["15m", "1h"],
    evaluate: (t, capital) => {
      const e = evalTrades(t, capital);
      const moved = t.filter((x) => x.mistakes.includes("Moví el stop")).length;
      return result([
        { label: "20 operaciones cerradas", ok: e.c.length >= 20, detail: `${e.c.length}` },
        { label: "Drawdown menor a 5 %", ok: e.dd < 5, detail: pct(e.dd) },
        { label: "Sin alejar el stop", ok: moved === 0, detail: moved ? `${moved} veces` : "Nunca" },
      ]);
    },
  },
  {
    key: "relacion_riesgo",
    name: "Ganar más de lo que se arriesga",
    level: "intermedio",
    goal: "Con al menos 15 operaciones, lograr una ganancia media por operación positiva en R (esperanza > 0).",
    rules: ["15 operaciones cerradas con stop.", "Esperanza en R mayor a cero."],
    tfs: ["1h", "4h"],
    evaluate: (t) => {
      const rs = closed(t)
        .map((x) => x.r)
        .filter((r): r is number => r != null);
      const avg = rs.length ? rs.reduce((s, r) => s + r, 0) / rs.length : null;
      return result([
        { label: "15 operaciones con R", ok: rs.length >= 15, detail: `${rs.length}` },
        { label: "Esperanza > 0 R", ok: avg != null && avg > 0, detail: avg == null ? "Sin datos" : `${avg.toFixed(2)} R por operación` },
      ]);
    },
  },
  {
    key: "sin_revancha",
    name: "Sin revancha",
    level: "avanzado",
    goal: "30 operaciones sin entrar dentro de los 15 minutos siguientes a una pérdida y sin aumentar el riesgo después de perder.",
    rules: ["30 operaciones.", "Después de una pérdida, esperar 15 minutos de mercado.", "No subir el riesgo después de perder."],
    tfs: ["5m", "15m"],
    evaluate: (t) => {
      const s = [...t].sort((a, b) => a.openedAt - b.openedAt);
      let revenge = 0;
      for (let i = 1; i < s.length; i++) {
        const prev = s[i - 1] as ChallengeTrade;
        const cur = s[i] as ChallengeTrade;
        if (prev.closedAt != null && (prev.pnl ?? 0) - prev.fees < 0 && cur.openedAt - prev.closedAt < 15 * 60_000) revenge++;
        else if (prev.closedAt != null && (prev.pnl ?? 0) - prev.fees < 0 && (cur.riskAmount ?? 0) > (prev.riskAmount ?? 0) * 1.2) revenge++;
      }
      return result([
        { label: "30 operaciones", ok: s.length >= 30, detail: `${s.length}` },
        {
          label: "Sin entradas de revancha",
          ok: revenge === 0,
          detail: revenge ? `${revenge} entradas apuradas o con más riesgo después de perder` : "Ninguna",
        },
      ]);
    },
  },
  {
    key: "profesional_consistente",
    name: "Consistencia profesional",
    level: "profesional",
    goal: "50 operaciones con riesgo ≤ 1 %, drawdown < 8 %, plan respetado en el 90 % y resultado neto positivo después de costos.",
    rules: ["50 operaciones cerradas.", "Riesgo ≤ 1 % en todas.", "Drawdown < 8 %.", "Plan respetado ≥ 90 %.", "Neto positivo."],
    tfs: ["15m", "1h", "4h"],
    evaluate: (t, capital) => {
      const e = evalTrades(t, capital);
      const marked = t.filter((x) => x.planFollowed != null);
      const planPct = marked.length ? (100 * marked.filter((x) => x.planFollowed).length) / marked.length : 0;
      return result([
        { label: "50 operaciones cerradas", ok: e.c.length >= 50, detail: `${e.c.length}` },
        {
          label: "Riesgo ≤ 1 %",
          ok: e.risks.length > 0 && e.risks.every((r) => r <= 1 + 1e-9),
          detail: e.risks.length ? `máximo ${pct(Math.max(...e.risks))}` : "Sin datos",
        },
        { label: "Drawdown < 8 %", ok: e.dd < 8, detail: pct(e.dd) },
        { label: "Plan respetado ≥ 90 %", ok: planPct >= 90, detail: `${planPct.toFixed(0)} %` },
        { label: "Neto positivo", ok: e.net > 0, detail: e.net.toFixed(2) },
      ]);
    },
  },
];

export const CHALLENGE_BY_KEY = new Map(CHALLENGES.map((c) => [c.key, c]));

/** Resumen de un repaso sin desafío (o además del desafío). */
export function practiceSummary(t: ChallengeTrade[], capital: number) {
  const e = evalTrades(t, capital);
  const rs = e.c.map((x) => x.r).filter((r): r is number => r != null);
  const wins = e.c.filter((x) => (x.pnl ?? 0) - x.fees > 0).length;
  return {
    trades: e.n,
    closed: e.c.length,
    net: Math.round(e.net * 100) / 100,
    returnPct: capital > 0 ? (100 * e.net) / capital : 0,
    maxDrawdownPct: e.dd,
    winRate: e.c.length ? (100 * wins) / e.c.length : null,
    avgR: rs.length ? rs.reduce((s, r) => s + r, 0) / rs.length : null,
    withoutStop: t.filter((x) => x.stop == null).length,
    planRate: t.filter((x) => x.planFollowed != null).length
      ? (100 * t.filter((x) => x.planFollowed).length) / t.filter((x) => x.planFollowed != null).length
      : null,
  };
}

// --- Biblioteca de conceptos ---

export type Lesson = { key: string; topic: string; title: string; level: Level; body: string[]; practice?: string };

export const LESSON_TOPICS = [
  "Gestión del riesgo",
  "Forex",
  "Futuros",
  "Análisis técnico",
  "Estructura de mercado",
  "Flujo de órdenes",
  "Backtesting",
  "Psicología",
  "Macro",
] as const;

export const LESSONS: Lesson[] = [
  {
    key: "riesgo_r",
    topic: "Gestión del riesgo",
    title: "El riesgo se define antes de entrar: qué es «R»",
    level: "inicial",
    body: [
      "R es lo que perdés si toca el stop. Si arriesgás 100 USD y ganás 200, ganaste 2 R.",
      "El tamaño de la posición sale del riesgo, no al revés: tamaño = dinero a arriesgar ÷ (distancia al stop × valor del punto).",
      "Arriesgar un porcentaje fijo y chico (0,5 %–1 %) permite sobrevivir rachas perdedoras que van a llegar: con 1 % por operación, 10 pérdidas seguidas son ≈ −9,6 %.",
      "La esperanza (ganancia media por operación en R) importa más que el porcentaje de aciertos: se puede ganar acertando 35 % si las ganadoras valen 3 R.",
    ],
    practice: "Desafío «Riesgo constante».",
  },
  {
    key: "apalancamiento_margen",
    topic: "Gestión del riesgo",
    title: "Apalancamiento y margen",
    level: "inicial",
    body: [
      "El margen es la garantía que pide el broker o la cámara para abrir una posición; no es el riesgo.",
      "El apalancamiento multiplica resultados en las dos direcciones. Un contrato ES mueve 50 USD por punto: 20 puntos son 1000 USD.",
      "El riesgo real se mide con el stop y el valor del punto, no con el margen depositado.",
    ],
  },
  {
    key: "fx_pip_lote",
    topic: "Forex",
    title: "Pips, lotes y valor del pip",
    level: "inicial",
    body: [
      "Un pip es 0,0001 en la mayoría de los pares y 0,01 en los pares contra el yen.",
      "Un lote estándar son 100 000 unidades de la moneda base; un mini, 10 000; un micro, 1000.",
      "En EUR/USD, 1 pip por lote vale 10 USD. En USD/JPY, 1 pip por lote vale 1000 JPY, que se pasan a dólares al tipo de cambio.",
      "No existe «el» precio del Forex: cada proveedor publica el suyo. El tipo del BCE es una referencia diaria, no un precio operado.",
    ],
  },
  {
    key: "fx_sesiones",
    topic: "Forex",
    title: "Sesiones y horario de verano",
    level: "inicial",
    body: [
      "Sídney, Tokio, Londres y Nueva York abren a horas locales fijas; en hora argentina cambian cuando esos países pasan a horario de verano.",
      "El solapamiento Londres–Nueva York suele concentrar volumen y rango, pero no es una regla: hay que medirlo con datos.",
    ],
  },
  {
    key: "fut_especificaciones",
    topic: "Futuros",
    title: "Especificaciones: tick, valor del tick y multiplicador",
    level: "inicial",
    body: [
      "Cada contrato tiene un tick mínimo y un valor por tick. ES: tick 0,25 = 12,50 USD (50 USD por punto). MES: tick 0,25 = 1,25 USD.",
      "Calcular el riesgo sin el valor real del tick lleva a tamaños equivocados por 10× o más.",
      "Los contratos vencen. El último día de negociación y el primer día de aviso (en físicos) cambian según el producto.",
    ],
  },
  {
    key: "fut_continuas",
    topic: "Futuros",
    title: "Series continuas: sin ajuste, por diferencia y por ratio",
    level: "intermedio",
    body: [
      "Una serie continua pega contratos sucesivos. Sin ajuste, aparecen saltos falsos en cada cambio de contrato.",
      "Ajuste por diferencia (back-adjusted) resta la brecha a la historia anterior: conserva puntos, cambia niveles de precio pasados.",
      "Ajuste por ratio conserva porcentajes. Ninguna es «el precio real» de una fecha pasada: para niveles exactos, mirar el contrato individual.",
      "Un backtest sobre una continua sin ajuste puede registrar ganancias o pérdidas que nunca existieron.",
    ],
  },
  {
    key: "estructura",
    topic: "Estructura de mercado",
    title: "Máximos, mínimos, BOS y CHoCH",
    level: "intermedio",
    body: [
      "Un máximo de giro (swing) se confirma recién cuando pasan velas a su derecha: no se conoce en tiempo real.",
      "BOS (ruptura de estructura): el precio supera el último máximo en una tendencia alcista. CHoCH (cambio de carácter): rompe en contra de la tendencia previa.",
      "Son interpretaciones con reglas: dos personas con parámetros distintos marcan estructuras distintas. El sistema muestra cómo detectó cada una.",
    ],
  },
  {
    key: "patrones",
    topic: "Análisis técnico",
    title: "Patrones de velas: qué son y qué no son",
    level: "inicial",
    body: [
      "Un envolvente, un martillo o un doji describen una vela o un grupo de velas con reglas exactas.",
      "Un patrón aislado no garantiza ningún movimiento: su valor se mide con estadísticas sobre muchos casos y con contexto.",
    ],
  },
  {
    key: "orderflow",
    topic: "Flujo de órdenes",
    title: "Volumen, delta y profundidad: datos reales o nada",
    level: "avanzado",
    body: [
      "El delta es volumen comprador menos vendedor. Hace falta saber de qué lado se hizo cada operación: no se puede sacar de una vela OHLC.",
      "La profundidad (DOM) y el tiempo y ventas son datos aparte, con licencia propia en futuros de CME.",
      "El sistema solo muestra delta y CVD donde el proveedor da el volumen comprador (Binance). Para futuros, hace falta un proveedor con licencia.",
    ],
  },
  {
    key: "backtest_sesgos",
    topic: "Backtesting",
    title: "Sesgos que inventan resultados",
    level: "intermedio",
    body: [
      "Mirar el futuro (look-ahead): usar el cierre de la vela para entrar en esa misma vela.",
      "Sobreoptimización: probar cientos de combinaciones y quedarse con la mejor sobre los mismos datos.",
      "Supervivencia: probar solo con activos que existen hoy.",
      "Sin costos: un sistema rentable sin spread ni comisiones puede perder con costos reales.",
      "Remedios: separar datos fuera de muestra, walk-forward, Monte Carlo y mirar cuánto cambia el resultado con parámetros vecinos.",
    ],
    practice: "Probar una plantilla y comparar dentro y fuera de muestra.",
  },
  {
    key: "psicologia",
    topic: "Psicología",
    title: "Patrones de conducta en el registro",
    level: "inicial",
    body: [
      "Sobreoperar, entrar enseguida después de una pérdida (revancha) o entrar por miedo a perderse el movimiento aparecen en el diario como patrones medibles.",
      "El sistema solo señala patrones en tus registros: no es un diagnóstico psicológico.",
    ],
    practice: "Desafío «Sin revancha».",
  },
  {
    key: "macro",
    topic: "Macro",
    title: "Datos macro: hecho, expectativa y reacción",
    level: "intermedio",
    body: [
      "Un dato (IPC, empleo) es un hecho publicado. La «sorpresa» es la diferencia con lo esperado (consenso), que requiere una fuente de consenso.",
      "La reacción del precio depende de expectativas y posicionamiento: el mismo dato puede mover el mercado en sentidos distintos en distintos momentos.",
    ],
  },
];

export const LESSON_BY_KEY = new Map(LESSONS.map((l) => [l.key, l]));
