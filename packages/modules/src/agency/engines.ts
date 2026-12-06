import { type Ctx, can, formatMoney, todayAR } from "@agencyos/core";
import { COMMITTEE_VERDICT_LABEL, MEMBER_LABEL, VOTE_LABEL } from "@agencyos/core/committee";
import { getMonthGoals } from "../business/goals";
import { clientsHealth } from "../crm/health";
import { evalLearning, listEvals } from "../decide/service";
import { fxOverview } from "../fx/queries";
import { listIntel, topIntel } from "../intel/service";
import { convokeCommittee } from "../invest/committee";
import { lifeOverview } from "../life/queries";
import { marketOverview, portfolioAnalysis } from "../market/queries";
import { collectResearch, createResearch } from "../research/service";
import { retainerMrr } from "../retainers/service";
import { getToday, moneySummary } from "../today/queries";
import { competitionOverview, listVentures } from "../ventures/queries";
import { searchMemory } from "./memory";
import { listOpportunities, scanOpportunities } from "./opportunities";
import type { AgencyAgent, EngineKey } from "./registry";

/**
 * Motores propios (docs/20 §2, «motores antes que chatbots»): cada uno responde con TUS datos y reglas fijas, sin IA ni
 * costo. Lo usan las misiones de la Central, los informes y el MCP. Nunca escriben fuera de su módulo (como mucho guardan
 * un informe del comité, una investigación o una oportunidad detectada) y nunca operan dinero.
 */
export type Signal = "ok" | "atencion" | "alerta" | "info";
export type EngineResult = { md: string; signal: Signal; data: Record<string, unknown>; links: { label: string; href: string }[] };

const li = (xs: string[], empty = "Nada para destacar.") => (xs.length ? xs.map((x) => `- ${x}`).join("\n") : `- ${empty}`);
const pct = (n: number | null | undefined, d = 0) =>
  n === null || n === undefined ? "s/d" : `${n >= 0 ? "+" : "−"}${Math.abs(n).toLocaleString("es-AR", { maximumFractionDigits: d })} %`;
const money = (arr: { currency: string; total: string }[]) => (arr.length ? arr.map((x) => formatMoney(x.total, x.currency)).join(" + ") : "0");
const worst = (...s: Signal[]): Signal => (s.includes("alerta") ? "alerta" : s.includes("atencion") ? "atencion" : s.includes("ok") ? "ok" : "info");

/** Primer símbolo en mayúsculas del pedido (BTC, AAPL, GGAL, AL30). */
export function symbolFrom(text: string): { tipo: string; simbolo: string } | null {
  const raw = text.match(/\b([A-Z][A-Z0-9.]{1,9})\b/g)?.find((s) => !["ETF", "USD", "ARS", "MEP", "CCL", "IA", "AI", "SP", "CEO", "CFO", "COO"].includes(s));
  if (!raw) return null;
  const lower = text.toLowerCase();
  const tipo =
    /cripto|crypto|coin|bitcoin|ether/.test(lower) || ["BTC", "ETH", "SOL", "USDT", "ADA", "XRP", "BNB", "DOGE"].includes(raw)
      ? "crypto"
      : /cedear/.test(lower)
        ? "cedear"
        : /bono|on\b|obligaci/.test(lower)
          ? "bond"
          : /merval|byma|argentin/.test(lower)
            ? "stock_ar"
            : /etf/.test(lower)
              ? "etf"
              : "stock_us";
  return { tipo, simbolo: raw };
}

type Engine = (ctx: Ctx, input: { instruction: string; agent?: AgencyAgent; today: string }) => Promise<EngineResult>;

const ENGINE_IMPL: Record<EngineKey, Engine> = {
  async prioridades(ctx, { today }) {
    const d = await getToday(ctx, { userId: ctx.userId ?? "", now: new Date(`${today}T12:00:00-03:00`) });
    const focus = d.focus.slice(0, 5).map((f) => `${f.task.title}${f.task.projectName ? ` (${f.task.projectName})` : ""}`);
    const catchUp = d.catchUp.slice(0, 8).map((c) => `${c.title}${c.subtitle ? `: ${c.subtitle}` : ""}`);
    const stalled = d.projects.filter((p) => p.stalled).map((p) => p.name);
    const signal: Signal = d.counts.overdue > 5 ? "alerta" : d.counts.overdue > 0 || stalled.length ? "atencion" : "ok";
    return {
      md: `## Prioridades de hoy\n${d.counts.forToday} para hoy, ${d.counts.overdue} vencidas, ${d.counts.inbox} en la Bandeja.\n\n**Foco**\n${li(focus, "No hay tareas marcadas para hoy.")}\n\n**Para ponerse al día**\n${li(catchUp)}\n\n**Proyectos frenados**\n${li(stalled, "Ninguno.")}`,
      signal,
      data: { counts: d.counts, focus, catchUp, stalled },
      links: [{ label: "Abrir Hoy", href: "/hoy" }],
    };
  },

  async cfo(ctx, { today }) {
    if (!can(ctx, "read", "finance")) return noAccess("finanzas");
    const [m, mrr, ventures] = await Promise.all([moneySummary(ctx, today), retainerMrr(ctx), listVentures(ctx, today)]);
    const issues: string[] = [];
    for (const cur of new Set([...m.income.map((x) => x.currency), ...m.expense.map((x) => x.currency)])) {
      const inc = Number(m.income.find((x) => x.currency === cur)?.total ?? 0);
      const exp = Number(m.expense.find((x) => x.currency === cur)?.total ?? 0);
      if (exp > inc) issues.push(`En ${cur} gastaste más de lo que entró este mes (${formatMoney(String(exp - inc), cur)} de diferencia).`);
    }
    const overduePay = m.payable.filter((p) => p.next && p.next < today);
    if (overduePay.length) issues.push("Hay pagos con vencimiento pasado.");
    for (const v of ventures) for (const p of v.summary.problems) issues.push(`${v.venture.name}: ${p}`);
    const vLines = ventures
      .filter((v) => v.summary.last)
      .map(
        (v) =>
          `${v.venture.name}: ventas ${formatMoney(String(v.summary.last?.sales ?? 0), v.venture.currency)} en ${v.summary.last?.month} (${pct(v.summary.vsPrev)} vs. mes anterior), margen neto 12 meses ${v.summary.netMargin12 === null ? "s/d" : `${Math.round(v.summary.netMargin12)} %`}`,
      );
    return {
      md: `## Finanzas (${m.month})\n- Ingresos: ${money(m.income)}\n- Gastos: ${money(m.expense)}\n- Por cobrar: ${money(m.receivable)}\n- Por pagar: ${money(m.payable)}\n- Ingreso recurrente (abonos): ${money(mrr.byCurrency)}\n\n**Tus negocios**\n${li(vLines, "Todavía no cargaste meses en Negocios.")}\n\n**Problemas**\n${li(issues, "No se ven problemas en los números cargados.")}\n\n_Montos por moneda, sin convertir._`,
      signal: issues.length > 2 ? "alerta" : issues.length ? "atencion" : m.hasData ? "ok" : "info",
      data: { summary: m, mrr: mrr.byCurrency, issues },
      links: [
        { label: "Finanzas", href: "/finanzas" },
        { label: "Negocios", href: "/negocios" },
      ],
    };
  },

  async coo(ctx, { today }) {
    const d = await getToday(ctx, { userId: ctx.userId ?? "", now: new Date(`${today}T12:00:00-03:00`) });
    const blocked = d.projects.filter((p) => p.status === "blocked").map((p) => p.name);
    const stalled = d.projects.filter((p) => p.stalled && p.status !== "blocked").map((p) => p.name);
    const noAction = d.catchUp.filter((c) => c.kind === "project_no_action").map((c) => c.title);
    const signal: Signal = blocked.length || d.counts.overdue > 5 ? "alerta" : stalled.length || noAction.length ? "atencion" : "ok";
    return {
      md: `## Operaciones\n- Proyectos activos: ${d.projects.length}\n- Tareas vencidas: ${d.counts.overdue}\n- Semana: ${d.week.done} de ${d.week.total} hechas\n\n**Bloqueados**\n${li(blocked, "Ninguno.")}\n\n**Frenados (más de 14 días sin movimiento o en pausa)**\n${li(stalled, "Ninguno.")}\n\n**Sin siguiente acción**\n${li(noAction, "Todos tienen siguiente acción.")}`,
      signal,
      data: { blocked, stalled, noAction, overdue: d.counts.overdue, week: d.week },
      links: [{ label: "Proyectos", href: "/proyectos" }],
    };
  },

  async comite(ctx, { instruction, today }) {
    if (!can(ctx, "read", "investment")) return noAccess("inversiones");
    const s = symbolFrom(instruction);
    if (!s)
      return {
        md: "## Comité de inversión\nNo encontré el símbolo del activo en el pedido. Escribilo en mayúsculas (por ejemplo: «¿conviene comprar AAPL?», «BTC», «cedear KO»).",
        signal: "info",
        data: {},
        links: [{ label: "Convocar al comité", href: "/inversiones/comite" }],
      };
    const r = await convokeCommittee(ctx, { tipo: s.tipo, simbolo: s.simbolo }, { today, save: can(ctx, "create", "investment") });
    const rep = r.report;
    const votes = rep.members.map((m) => `${MEMBER_LABEL[m.key]}: **${VOTE_LABEL[m.vote]}** — ${m.summary}`);
    return {
      md: `## Comité de inversión: ${rep.symbol}\n**${COMMITTEE_VERDICT_LABEL[rep.verdict]}** (${rep.score}/100)\n\n${rep.thesis}\n\n**Votos**\n${li(votes)}\n\n**Desacuerdos**\n${li(
        rep.disagreements.map((d) => d.text),
        "Ninguno.",
      )}\n\n**Riesgos**\n${li(rep.risks.slice(0, 5))}\n\n**Falta saber**\n${li(rep.missing.slice(0, 5))}\n\n${rep.conclusion}`,
      signal: rep.verdict === "desfavorable" ? "atencion" : "info",
      data: { verdict: rep.verdict, score: rep.score, symbol: rep.symbol, votes: rep.members.map((m) => ({ key: m.key, vote: m.vote })) },
      links: [{ label: "Ver el informe del comité", href: r.id ? `/inversiones/comite/${r.id}` : "/inversiones/comite" }],
    };
  },

  async cartera(ctx, { today }) {
    if (!can(ctx, "read", "investment")) return noAccess("inversiones");
    const x = await portfolioAnalysis(ctx, { period: "1a", today });
    if (x.empty)
      return {
        md: "## Cartera\nTodavía no hay operaciones cargadas en Inversiones.",
        signal: "info",
        data: {},
        links: [{ label: "Inversiones", href: "/inversiones" }],
      };
    const p = (f: number | null | undefined) => (f === null || f === undefined ? "s/d" : pct(f * 100, 1));
    const findings = x.health.findings.map((h) => `${h.title}: ${h.text}`);
    return {
      md: `## Cartera (último año)\n- Rendimiento: ${p(x.ret)}${x.vsBenches.length ? ` (${x.vsBenches.map((b) => `${b.label} ${p(b.ret)}`).join(", ")})` : ""}\n- Volatilidad: ${p(x.risk.vol)} · peor caída: ${p(x.risk.maxDrawdown)}\n- Salud: ${x.health.label} (${x.health.score}/100)\n- Posiciones equivalentes: ${x.concentration.effectiveN?.toFixed(1) ?? "s/d"}\n\n**Hallazgos**\n${li(findings)}`,
      signal: x.health.score < 50 ? "alerta" : x.health.score < 70 ? "atencion" : "ok",
      data: { ret: x.ret, health: x.health.score, findings },
      links: [{ label: "Análisis de cartera", href: "/inversiones/analisis" }],
    };
  },

  async macro(ctx, { today }) {
    const [fx, mk] = await Promise.all([
      can(ctx, "read", "fx") ? fxOverview(ctx, today).catch(() => null) : Promise.resolve(null),
      can(ctx, "read", "investment") ? marketOverview(ctx, { today }).catch(() => null) : Promise.resolve(null),
    ]);
    const lines: string[] = [];
    if (fx && !fx.empty) {
      for (const c of fx.cards.filter((c) => ["oficial", "blue", "bolsa", "contadoconliqui"].includes(c.key)))
        lines.push(
          `${c.name}: ${c.sell === null ? "s/d" : formatMoney(String(c.sell), "ARS")} (${pct(c.changes.d30 === null ? null : c.changes.d30 * 100, 1)} en 30 días)`,
        );
      if (fx.indicators.lastInflation) lines.push(`Inflación del último mes: ${fx.indicators.lastInflation.value} %`);
      if (fx.indicators.risk) lines.push(`Riesgo país: ${fx.indicators.risk.value}`);
    }
    if (mk) {
      lines.push(`Termómetro Wall Street: ${mk.thermo.us.score === null ? "s/d" : Math.round(mk.thermo.us.score)} — ${mk.thermo.us.reading}`);
      lines.push(`Termómetro Argentina: ${mk.thermo.ar.score === null ? "s/d" : Math.round(mk.thermo.ar.score)} — ${mk.thermo.ar.reading}`);
      if (mk.thermo.crypto) lines.push(`Miedo y codicia cripto: ${mk.thermo.crypto.value} (${mk.thermo.crypto.label})`);
    }
    const insights = fx?.insights.map((i) => `${i.title}: ${i.body}`) ?? [];
    return {
      md: `## Macro\n${li(lines, "Todavía no hay datos de mercado ni cotizaciones.")}\n\n**Qué está pasando**\n${li(insights.slice(0, 5))}`,
      signal: "info",
      data: { lines, insights },
      links: [
        { label: "Divisas", href: "/divisas" },
        { label: "Mercado", href: "/inversiones/mercado" },
      ],
    };
  },

  async investigacion(ctx, { instruction }) {
    const topic = instruction
      .replace(/^(investig[aá]|averigu[aá]|estudi[aá]|analiz[aá])\s+(sobre\s+)?/i, "")
      .trim()
      .slice(0, 200);
    if (!can(ctx, "create", "agency") || topic.length < 3)
      return {
        md: "## Investigación\nDecime el tema a investigar.",
        signal: "info",
        data: {},
        links: [{ label: "Investigaciones", href: "/central/investigaciones" }],
      };
    const lower = topic.toLowerCase();
    const kind = /acci|cripto|bono|invers|mercado financ|dólar|dolar/.test(lower)
      ? "financiera"
      : /ia\b|software|tecnolog|framework|api|programa|mcp|modelo/.test(lower)
        ? "tecnologica"
        : /paper|tesis|materia|universidad|académ|academ/.test(lower)
          ? "academica"
          : /negocio|empresa|venta|tienda|libr|editorial|mercado|import/.test(lower)
            ? "empresarial"
            : "general";
    const r = await createResearch(ctx, { topic, kind });
    const c = await collectResearch(ctx, r.id);
    return {
      md: `## Investigación: ${topic}\nSe creó la investigación y se juntaron ${c.added} fuentes por área.${c.errors.length ? `\n\nNo respondieron: ${c.errors.slice(0, 3).join("; ")}` : ""}\n\nAbrila para ver qué tan contrastada está cada área y escribir (o pedir) la síntesis.`,
      signal: "info",
      data: { researchId: r.id, added: c.added },
      links: [{ label: "Abrir la investigación", href: `/central/investigaciones/${r.id}` }],
    };
  },

  async oportunidades(ctx, { today }) {
    const scan = can(ctx, "create", "agency") ? await scanOpportunities(ctx, today) : { found: 0, added: 0 };
    const { rows } = await listOpportunities(ctx, { limit: 8 });
    return {
      md: `## Oportunidades\nEl escáner revisó tus datos: ${scan.found} detectadas, ${scan.added} nuevas.\n\n${li(
        rows.map((o) => `${o.title} (potencial ${o.potential}/5)`),
        "No hay oportunidades abiertas.",
      )}`,
      signal: scan.added ? "atencion" : "info",
      data: { added: scan.added, open: rows.length },
      links: [{ label: "Oportunidades", href: "/central/oportunidades" }],
    };
  },

  async inteligencia(ctx, { instruction, agent }) {
    const channel = agent?.engine.kind === "engine" ? agent.engine.href?.match(/canal=([a-z]+)/)?.[1] : undefined;
    const q = channel ? undefined : instruction.length > 3 && instruction.length < 80 ? instruction : undefined;
    let items = await topIntel(ctx, { channel, days: 7, limit: 8, q });
    if (!items.length && q) items = await topIntel(ctx, { channel, days: 7, limit: 8 });
    return {
      md: `## Inteligencia${channel ? ` · ${channel}` : ""}\n${li(
        items.map((i) => `[${i.title}](${i.url}) — ${i.publisher ?? "s/d"}, confiabilidad ${i.reliability}${i.affectsYou ? ` · **${i.affectsYou}**` : ""}`),
        "No hay novedades guardadas en los últimos 7 días (se actualizan solas cada mañana).",
      )}`,
      signal: items.some((i) => i.affectsYou) ? "alerta" : "info",
      data: { items: items.map((i) => ({ id: i.id, title: i.title, url: i.url })) },
      links: [{ label: "Inteligencia", href: channel ? `/inteligencia?canal=${channel}` : "/inteligencia" }],
    };
  },

  async competencia(ctx) {
    const comp = await competitionOverview(ctx);
    const lines: string[] = [];
    for (const v of comp) {
      for (const g of v.gaps.filter((g) => g.position === "caro" || g.position === "barato").slice(0, 5))
        lines.push(
          `${v.venture.name} · ${g.product}: estás ${g.position === "caro" ? "más caro" : "más barato"} (${pct(g.gapPct)}) que el promedio de la competencia`,
        );
      for (const b of v.best.filter((b) => (b.savingPct ?? 0) >= 8).slice(0, 3))
        lines.push(`${v.venture.name} · ${b.product}: ${b.best?.name} cotiza ${Math.round(b.savingPct ?? 0)} % abajo del promedio`);
    }
    return {
      md: `## Competencia y proveedores\n${li(lines, "No hay diferencias de precio relevantes en lo relevado (o todavía no cargaste precios).")}`,
      signal: lines.some((l) => l.includes("más caro")) ? "atencion" : "info",
      data: { lines },
      links: [{ label: "Negocios", href: "/negocios" }],
    };
  },

  async negocios(ctx, { today }) {
    const vs = await listVentures(ctx, today);
    const lines = vs.map((v) => {
      const s = v.summary;
      const parts = [
        s.last
          ? `ventas ${formatMoney(String(s.last.sales), v.venture.currency)} en ${s.last.month} (${pct(s.vsPrev)} vs. anterior, ${pct(s.vsYearAgo)} vs. año pasado)`
          : "sin meses cargados",
      ];
      if (v.lowStock) parts.push(`${v.lowStock} productos con stock bajo`);
      if (v.priceAlerts) parts.push(`${v.priceAlerts} precios fuera de línea`);
      return `**${v.venture.name}**: ${parts.join(" · ")}`;
    });
    const problems = vs.flatMap((v) => v.summary.problems.map((p) => `${v.venture.name}: ${p}`));
    return {
      md: `## Tus negocios\n${li(lines, "Todavía no cargaste negocios.")}\n\n**Problemas**\n${li(problems, "Ninguno en lo cargado.")}`,
      signal: problems.length > 1 ? "alerta" : problems.length || vs.some((v) => v.lowStock) ? "atencion" : vs.length ? "ok" : "info",
      data: { count: vs.length, problems },
      links: [{ label: "Negocios", href: "/negocios" }],
    };
  },

  async decisiones(ctx) {
    if (!can(ctx, "read", "evaluation")) return noAccess("¿Conviene?");
    const [pending, review, learn] = await Promise.all([listEvals(ctx, { status: "pending" }), listEvals(ctx, { status: "review" }), evalLearning(ctx)]);
    const hit = learn.reviewed ? Math.round(((learn.better + learn.asExpected) / learn.reviewed) * 100) : null;
    return {
      md: `## Decisiones\n- Sin decidir: ${pending.length}\n- Para revisar cómo salieron: ${review.length}\n- Revisadas: ${learn.reviewed} de ${learn.decided}${hit === null ? "" : ` (salieron igual o mejor de lo esperado: ${hit} %)`}\n\n**Para revisar**\n${li(
        review.slice(0, 5).map((r) => r.title),
        "Ninguna.",
      )}\n\n**Lo que aprendiste**\n${li(
        learn.lessons.slice(0, 3).map((l) => `${l.title}: ${l.learned}`),
        "Todavía nada registrado.",
      )}`,
      signal: review.length ? "atencion" : "info",
      data: { pending: pending.length, review: review.length, hitRate: hit },
      links: [{ label: "¿Conviene?", href: "/conviene" }],
    };
  },

  async objetivos(ctx, { today }) {
    const [life, month] = await Promise.all([
      can(ctx, "read", "life") ? lifeOverview(ctx, today).catch(() => null) : Promise.resolve(null),
      getMonthGoals(ctx, { today }).catch(() => null),
    ]);
    const behind = life?.activeGoals.filter((g) => g.progress.onTrack === false).map((g) => `${g.title}: ${g.progress.text}`) ?? [];
    const monthBehind = month?.items.filter((i) => i.status === "behind").map((i) => `${i.label}: ${i.actualText} de ${i.targetText}`) ?? [];
    return {
      md: `## Objetivos\n**Metas personales atrasadas**\n${li(behind, "Ninguna.")}\n\n**Metas del mes del negocio atrasadas**\n${li(monthBehind, "Ninguna.")}${life ? `\n\nHábitos de hoy: ${life.doneToday} de ${life.dueToday.length}.` : ""}`,
      signal: behind.length + monthBehind.length > 2 ? "alerta" : behind.length || monthBehind.length ? "atencion" : "ok",
      data: { behind, monthBehind },
      links: [
        { label: "Vida → Metas", href: "/vida/metas" },
        { label: "Metas del mes", href: "/negocio" },
      ],
    };
  },

  async memoria(ctx, { instruction }) {
    const r = await searchMemory(ctx, instruction, { alsoBrain: true, limit: 6 });
    return {
      md: `## Lo que ya se sabe\n**Memoria**\n${li(
        r.memory.map((m) => `${m.title}: ${m.excerpt.slice(0, 200)}`),
        "Nada guardado sobre esto.",
      )}\n\n**Cerebro**\n${li(
        r.brain.map((h) => `${h.title} (${h.typeLabel}${h.date ? `, ${h.date}` : ""}): ${h.excerpts[0] ?? ""}`),
        "Nada en notas ni documentos.",
      )}`,
      signal: "info",
      data: { memory: r.memory.length, brain: r.brain.length },
      links: [
        { label: "Memoria", href: "/central/memoria" },
        { label: "Cerebro", href: "/cerebro" },
      ],
    };
  },

  async seguridad(ctx) {
    const affects = await listIntel(ctx, { channel: "ciber", view: "te_afecta", limit: 10 });
    const recent = await topIntel(ctx, { channel: "ciber", days: 7, limit: 5 });
    return {
      md: `## Seguridad\n**Te afectan**\n${li(
        affects.rows.map((i) => `[${i.title}](${i.url}) — ${i.affectsYou}`),
        "Nada de lo publicado coincide con WordPress, PHP ni los plugins de tus sitios monitoreados.",
      )}\n\n**Lo último**\n${li(
        recent.map((i) => `[${i.title}](${i.url})`),
        "Sin novedades esta semana.",
      )}`,
      signal: affects.rows.length ? "alerta" : "ok",
      data: { affects: affects.rows.length },
      links: [{ label: "Ciberseguridad", href: "/inteligencia?canal=ciber" }],
    };
  },

  async ejecutivo(ctx, { today }) {
    const parts = await Promise.all([
      ENGINE_IMPL.cfo(ctx, { instruction: "", today }),
      ENGINE_IMPL.coo(ctx, { instruction: "", today }),
      ENGINE_IMPL.negocios(ctx, { instruction: "", today }),
      ENGINE_IMPL.objetivos(ctx, { instruction: "", today }),
    ]);
    const health = await clientsHealth(ctx).catch(() => []);
    const risk = health.filter((c) => c.health.level === "risk").map((c) => c.name);
    return {
      md: `# Resumen ejecutivo\n${parts.map((p) => p.md.replace(/^## /, "### ")).join("\n\n")}\n\n### Clientes en riesgo\n${li(risk, "Ninguno.")}`,
      signal: worst(...parts.map((p) => p.signal), risk.length ? "atencion" : "ok"),
      data: { signals: parts.map((p) => p.signal), clientsAtRisk: risk },
      links: [{ label: "Informes", href: "/central/informes" }],
    };
  },
};

function noAccess(what: string): EngineResult {
  return { md: `No tenés permiso para ver ${what}.`, signal: "info", data: {}, links: [] };
}

export async function runEngine(ctx: Ctx, key: EngineKey, input: { instruction?: string; agent?: AgencyAgent; today?: string } = {}): Promise<EngineResult> {
  const impl = ENGINE_IMPL[key];
  return impl(ctx, { instruction: input.instruction ?? "", agent: input.agent, today: input.today ?? todayAR() });
}
