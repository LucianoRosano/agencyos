/**
 * Inteligencia personal (docs/22 · fases 9 a 11). Funciones puras sobre una «foto» de tu vida armada con datos
 * reales de cada módulo:
 *  - Perfil: hechos derivados que llegan como SUGERIDOS, con fuente, confianza y evidencia. Nada se da por cierto
 *    sin tu validación.
 *  - Escáner de oportunidades: reglas con motivo, beneficio, esfuerzo, costo, prioridad, horizonte, confianza y
 *    próxima acción. Incluye descansar y soltar, no solo hacer más.
 *  - Equilibrio: dimensiones independientes; sin dato no hay puntaje. Pesos y dimensiones configurables.
 * Un módulo apagado en Privacidad no entra en nada de esto.
 */

export const LIFE_MODULES = ["plan", "habits", "goals", "people", "journal", "learning", "money", "health", "home", "experiences"] as const;
export type LifeModule = (typeof LIFE_MODULES)[number];
export const LIFE_MODULE_LABEL: Record<LifeModule, string> = {
  plan: "Agenda, Mi día y Semana",
  habits: "Hábitos",
  goals: "Metas",
  people: "Personas",
  journal: "Diario y decisiones",
  learning: "Aprender",
  money: "Plata",
  health: "Salud",
  home: "Hogar",
  experiences: "Experiencias",
};

// ---------------------------------------------------------------- foto de la vida

export type LifeSnapshot = {
  today: string;
  enabled: Record<LifeModule, boolean>;
  week: { overloaded: number; light: number; restBroken: number; days: number } | null;
  habits: { name: string; rate30: number | null; paused: boolean }[];
  goals: { id: string; title: string; pct: number | null; onTrack: boolean | null; daysSinceUpdate: number; status: string }[];
  people: { id: string; name: string; contactIn: number | null }[];
  journal: { entries30: number; streak: number } | null;
  learning: { skills: { id: string; title: string; daysSince: number | null; status: string }[]; dueCards: number } | null;
  money: { savings: { id: string; title: string; status: string; pace: string; perMonth: number | null }[]; unusual: number } | null;
  health: {
    sleepAvg: number | null;
    sleepDays: number;
    sleepTarget: number | null;
    workoutsWeek: number;
    workoutsTarget: number | null;
    loggedDays28: number;
    checkupsOverdue: { id: string; title: string }[];
  } | null;
  home: {
    maintenanceOverdue: { id: string; title: string; days: number }[];
    warrantiesExpiring: { id: string; name: string; days: number }[];
    repairsOpen: number;
  } | null;
  fun: {
    sinceLastFun: number | null;
    doneLast90: number;
    wishes: number;
    recommendation: { id: string; title: string; day: string | null } | null;
    liked: string[];
  } | null;
  trips: { id: string; title: string; daysUntil: number | null; toSaveMonthly: number | null; over: number }[];
  postponed: { title: string; count: number }[];
};

// ---------------------------------------------------------------- perfil

export const FACT_CATEGORIES = ["preference", "habit", "pattern", "value", "constraint", "skill", "health", "money", "relationship", "other"] as const;
export type FactCategory = (typeof FACT_CATEGORIES)[number];
export const FACT_CATEGORY_LABEL: Record<FactCategory, string> = {
  preference: "Preferencia",
  habit: "Hábito",
  pattern: "Patrón",
  value: "Lo que valorás",
  constraint: "Límite o condición",
  skill: "Habilidad",
  health: "Salud",
  money: "Plata",
  relationship: "Vínculos",
  other: "Otro",
};
export const FACT_STATUS = ["suggested", "validated", "rejected"] as const;
export type FactStatus = (typeof FACT_STATUS)[number];
export const FACT_STATUS_LABEL: Record<FactStatus, string> = { suggested: "Sugerido", validated: "Validado", rejected: "Descartado" };

export type DerivedFact = {
  /** Clave estable de la regla: si la descartás, no vuelve a sugerirse igual. */
  key: string;
  statement: string;
  category: FactCategory;
  domain: LifeModule;
  confidence: number;
  evidence: string;
};

const pct = (v: number) => Math.round(v * 100);

/** Hechos que se pueden afirmar con los datos que hay (cada uno dice con cuántos datos). */
export function deriveFacts(s: LifeSnapshot): DerivedFact[] {
  const out: DerivedFact[] = [];
  const on = (m: LifeModule) => s.enabled[m];

  if (on("health") && s.health && s.health.sleepAvg !== null && s.health.sleepDays >= 14) {
    out.push({
      key: "health.sleep_avg",
      statement: `Dormís en promedio ${s.health.sleepAvg.toLocaleString("es-AR", { maximumFractionDigits: 1 })} h por noche.`,
      category: "health",
      domain: "health",
      confidence: Math.min(90, 50 + s.health.sleepDays),
      evidence: `Promedio de ${s.health.sleepDays} noches anotadas en los últimos 28 días.`,
    });
  }
  if (on("experiences") && s.fun && s.fun.liked.length) {
    out.push({
      key: `fun.liked.${[...s.fun.liked].sort().join("+")}`,
      statement: `Disfrutás especialmente: ${s.fun.liked.join(", ")}.`,
      category: "preference",
      domain: "experiences",
      confidence: 70,
      evidence: "Promedio de 4 o más en al menos 2 experiencias puntuadas de ese tipo.",
    });
  }
  if (on("habits")) {
    const solid = s.habits.filter((h) => !h.paused && h.rate30 !== null && h.rate30 >= 0.8);
    for (const h of solid.slice(0, 3)) {
      out.push({
        key: `habit.solid.${h.name.toLowerCase()}`,
        statement: `«${h.name}» ya es parte de tu rutina.`,
        category: "habit",
        domain: "habits",
        confidence: Math.min(90, pct(h.rate30 as number)),
        evidence: `Lo cumpliste el ${pct(h.rate30 as number)} % de las veces en los últimos 30 días.`,
      });
    }
  }
  if (on("plan") && s.postponed.length) {
    const top = s.postponed.filter((p) => p.count >= 3);
    if (top.length >= 2) {
      out.push({
        key: "plan.postpones",
        statement: "Hay tareas que postergás una y otra vez: suele pasar cuando son grandes o poco claras.",
        category: "pattern",
        domain: "plan",
        confidence: 60,
        evidence: `${top.length} tareas postergadas 3 veces o más (por ejemplo «${top[0]?.title}»).`,
      });
    }
  }
  if (on("learning") && s.learning) {
    const active = s.learning.skills.filter((k) => k.status === "active" && k.daysSince !== null && k.daysSince <= 7);
    if (active.length) {
      out.push({
        key: `learning.active.${active
          .map((k) => k.id)
          .sort()
          .join("+")}`,
        statement: `Estás aprendiendo activamente: ${active.map((k) => k.title).join(", ")}.`,
        category: "skill",
        domain: "learning",
        confidence: 80,
        evidence: "Practicaste en los últimos 7 días.",
      });
    }
  }
  if (on("journal") && s.journal && s.journal.entries30 >= 12) {
    out.push({
      key: "journal.writer",
      statement: "Escribir en el diario te sale con regularidad.",
      category: "habit",
      domain: "journal",
      confidence: 75,
      evidence: `${s.journal.entries30} días con entrada en los últimos 30.`,
    });
  }
  return out;
}

// ---------------------------------------------------------------- oportunidades

export type OppKind = "do" | "rest" | "letgo";
export const OPP_KIND_LABEL: Record<OppKind, string> = { do: "Hacer", rest: "Descansar", letgo: "Soltar" };
export type Horizon = "today" | "week" | "month" | "quarter";
export const HORIZON_LABEL: Record<Horizon, string> = { today: "Hoy", week: "Esta semana", month: "Este mes", quarter: "Próximos meses" };
export type Level = "low" | "medium" | "high";
export const LEVEL_LABEL: Record<Level, string> = { low: "Bajo", medium: "Medio", high: "Alto" };

export type Opportunity = {
  key: string;
  kind: OppKind;
  domain: LifeModule;
  title: string;
  reason: string;
  benefit: string;
  effort: Level;
  cost: string | null;
  priority: number;
  horizon: Horizon;
  confidence: number;
  next: { label: string; href: string };
};

/**
 * Reglas sobre datos reales. Prioridad 1 a 100 (más alta, más arriba). Lo descartado o pospuesto por vos no se
 * muestra (eso lo filtra quien llama). Cada regla exige su mínimo de datos; si no lo hay, no dice nada.
 */
export function scanOpportunities(s: LifeSnapshot): Opportunity[] {
  const out: Opportunity[] = [];
  const on = (m: LifeModule) => s.enabled[m];

  // Descansar: semana sobrecargada
  if (on("plan") && s.week && s.week.overloaded >= 2) {
    out.push({
      key: "rest.week_overloaded",
      kind: "rest",
      domain: "plan",
      title: "Sacá algo de la semana",
      reason: `${s.week.overloaded} días de esta semana tienen más de lo que entra.`,
      benefit: "Menos cosas a medias y más margen para lo importante.",
      effort: "low",
      cost: null,
      priority: 90,
      horizon: "week",
      confidence: 85,
      next: { label: "Ver la semana", href: "/vida/semana" },
    });
  }
  if (on("plan") && s.week && s.week.restBroken > 0) {
    out.push({
      key: "rest.rest_day_broken",
      kind: "rest",
      domain: "plan",
      title: "Cuidá tu día de descanso",
      reason: "Tu día de descanso tiene tareas o compromisos de trabajo.",
      benefit: "Descansar de verdad un día por semana sostiene el resto.",
      effort: "low",
      cost: null,
      priority: 80,
      horizon: "week",
      confidence: 85,
      next: { label: "Mover cosas en Semana", href: "/vida/semana" },
    });
  }
  // Descansar / disfrutar: hace mucho que no hacés algo que te guste
  if (on("experiences") && s.fun && s.fun.sinceLastFun !== null && s.fun.sinceLastFun >= 21) {
    const r = s.fun.recommendation;
    out.push({
      key: "rest.fun_gap",
      kind: "rest",
      domain: "experiences",
      title: r ? `Date un gusto: ${r.title}` : "Guardate medio día para algo que disfrutes",
      reason: `Hace ${s.fun.sinceLastFun} días que no anotás algo hecho de tu lista.`,
      benefit: "Hacer cosas que disfrutás recarga energía y le da sentido al resto.",
      effort: "low",
      cost: null,
      priority: 70,
      horizon: "week",
      confidence: 70,
      next: { label: "Ver Experiencias", href: "/vida/experiencias" },
    });
  }
  // Descansar: dormís menos que tu objetivo
  if (on("health") && s.health && s.health.sleepAvg !== null && s.health.sleepTarget !== null && s.health.sleepDays >= 5) {
    const gap = s.health.sleepTarget - s.health.sleepAvg;
    if (gap >= 0.5) {
      out.push({
        key: "rest.sleep_gap",
        kind: "rest",
        domain: "health",
        title: "Adelantá la hora de dormir",
        reason: `Venís durmiendo ${s.health.sleepAvg.toLocaleString("es-AR", { maximumFractionDigits: 1 })} h y tu objetivo es ${s.health.sleepTarget} h.`,
        benefit: "Dormir mejor suele ayudar con la energía y la concentración (recomendación general, no médica).",
        effort: "medium",
        cost: null,
        priority: 75,
        horizon: "week",
        confidence: Math.min(85, 40 + s.health.sleepDays * 3),
        next: { label: "Ver Salud", href: "/vida/salud" },
      });
    }
  }
  // Soltar: metas estancadas
  if (on("goals")) {
    for (const g of s.goals.filter((x) => x.status === "active" && x.daysSinceUpdate >= 45 && (x.pct ?? 0) < 50).slice(0, 2)) {
      out.push({
        key: `letgo.goal.${g.id}`,
        kind: "letgo",
        domain: "goals",
        title: `¿Seguís queriendo «${g.title}»?`,
        reason: `No avanzó en ${g.daysSinceUpdate} días${g.pct !== null ? ` y va ${g.pct} %` : ""}.`,
        benefit: "Pausar o soltar una meta que ya no te importa libera energía para las que sí.",
        effort: "low",
        cost: null,
        priority: 60,
        horizon: "month",
        confidence: 60,
        next: { label: "Revisar metas", href: "/vida/metas" },
      });
    }
  }
  // Soltar: hábitos que no prenden
  if (on("habits")) {
    const weak = s.habits.filter((h) => !h.paused && h.rate30 !== null && h.rate30 < 0.3);
    if (weak.length >= 2) {
      out.push({
        key: "letgo.habits_weak",
        kind: "letgo",
        domain: "habits",
        title: "Achicá la lista de hábitos",
        reason: `${weak.length} hábitos se cumplen menos del 30 % de las veces (${weak
          .slice(0, 2)
          .map((h) => `«${h.name}»`)
          .join(", ")}).`,
        benefit: "Menos hábitos, mejor sostenidos. Pausá los que hoy no entran.",
        effort: "low",
        cost: null,
        priority: 55,
        horizon: "week",
        confidence: 70,
        next: { label: "Ver hábitos", href: "/vida/habitos" },
      });
    }
  }
  // Hacer: personas
  if (on("people")) {
    const due = s.people.filter((p) => p.contactIn !== null && p.contactIn <= 0).sort((a, b) => (a.contactIn ?? 0) - (b.contactIn ?? 0));
    const first = due[0];
    if (first) {
      out.push({
        key: `do.contact.${first.id}`,
        kind: "do",
        domain: "people",
        title: `Escribile a ${first.name}`,
        reason: due.length > 1 ? `Hace rato que no hablan, y hay ${due.length - 1} más en la misma.` : "Hace rato que no hablan.",
        benefit: "Los vínculos se sostienen con contactos chicos y seguidos.",
        effort: "low",
        cost: null,
        priority: 65,
        horizon: "today",
        confidence: 80,
        next: { label: "Ver personas", href: "/vida/personas" },
      });
    }
  }
  // Hacer: salud (controles vencidos)
  if (on("health") && s.health?.checkupsOverdue.length) {
    const c = s.health.checkupsOverdue[0] as { id: string; title: string };
    out.push({
      key: `do.checkup.${c.id}`,
      kind: "do",
      domain: "health",
      title: `Sacá turno: ${c.title}`,
      reason: "Ya pasó la fecha que te habías puesto.",
      benefit: "Los controles al día evitan sorpresas.",
      effort: "low",
      cost: null,
      priority: 72,
      horizon: "week",
      confidence: 90,
      next: { label: "Ver turnos", href: "/vida/salud" },
    });
  }
  // Hacer: hogar
  if (on("home") && s.home) {
    const w = s.home.warrantiesExpiring[0];
    if (w) {
      out.push({
        key: `do.warranty.${w.id}`,
        kind: "do",
        domain: "home",
        title: `Revisá «${w.name}» antes de que venza la garantía`,
        reason: `La garantía vence en ${w.days} ${w.days === 1 ? "día" : "días"}.`,
        benefit: "Si algo anda mal, después del vencimiento lo pagás vos.",
        effort: "low",
        cost: null,
        priority: 62,
        horizon: w.days <= 14 ? "week" : "month",
        confidence: 95,
        next: { label: "Ver Hogar", href: "/vida/hogar" },
      });
    }
    const m = s.home.maintenanceOverdue[0];
    if (m) {
      out.push({
        key: `do.maintenance.${m.id}`,
        kind: "do",
        domain: "home",
        title: m.title,
        reason: `Está atrasado ${m.days} ${m.days === 1 ? "día" : "días"}.`,
        benefit: "El mantenimiento a tiempo sale más barato que la reparación.",
        effort: "medium",
        cost: null,
        priority: 50,
        horizon: "week",
        confidence: 95,
        next: { label: "Ver Hogar", href: "/vida/hogar" },
      });
    }
  }
  // Hacer: aprender (habilidad abandonada + hay un día liviano)
  if (on("learning") && s.learning) {
    const stale = s.learning.skills.filter((k) => k.status === "active" && k.daysSince !== null && k.daysSince >= 14);
    const k = stale[0];
    if (k && (s.week?.light ?? 0) > 0) {
      out.push({
        key: `do.practice.${k.id}`,
        kind: "do",
        domain: "learning",
        title: `Retomá «${k.title}»`,
        reason: `Hace ${k.daysSince} días que no practicás y esta semana tenés días livianos.`,
        benefit: "Una práctica corta evita perder lo que ya aprendiste.",
        effort: "medium",
        cost: null,
        priority: 45,
        horizon: "week",
        confidence: 70,
        next: { label: "Ver habilidad", href: `/vida/aprender/${k.id}` },
      });
    }
    if (s.learning.dueCards >= 20) {
      out.push({
        key: "do.cards_due",
        kind: "do",
        domain: "learning",
        title: `Repasá ${s.learning.dueCards} tarjetas`,
        reason: "Se acumularon tarjetas para repasar.",
        benefit: "Repasar a tiempo es lo que hace que se fije.",
        effort: "medium",
        cost: null,
        priority: 40,
        horizon: "today",
        confidence: 90,
        next: { label: "Repasar", href: "/vida/aprender/repasar" },
      });
    }
  }
  // Hacer: plata
  if (on("money") && s.money) {
    const behind = s.money.savings.find((g) => g.status === "active" && (g.pace === "behind" || g.pace === "late"));
    if (behind) {
      out.push({
        key: `do.savings.${behind.id}`,
        kind: "do",
        domain: "money",
        title: `Poné al día «${behind.title}»`,
        reason: behind.pace === "late" ? "Ya pasó la fecha y falta plata." : "Vas atrasado respecto de la fecha que pusiste.",
        benefit: "Un aporte ahora o una fecha más realista te devuelve el control.",
        effort: "medium",
        cost: behind.perMonth !== null ? `$ ${Math.round(behind.perMonth).toLocaleString("es-AR")} por mes` : null,
        priority: 58,
        horizon: "month",
        confidence: 80,
        next: { label: "Ver Plata", href: "/vida/plata" },
      });
    }
  }
  if (on("experiences")) {
    const t = s.trips.find((x) => x.toSaveMonthly !== null && x.daysUntil !== null && x.daysUntil <= 120);
    if (t) {
      out.push({
        key: `do.trip_save.${t.id}`,
        kind: "do",
        domain: "experiences",
        title: `Separá plata para «${t.title}»`,
        reason: `Faltan ${t.daysUntil} días y quedan gastos sin pagar.`,
        benefit: "Llegar al viaje con todo pagado.",
        effort: "low",
        cost: `$ ${Math.round(t.toSaveMonthly as number).toLocaleString("es-AR")} por mes`,
        priority: 52,
        horizon: "month",
        confidence: 85,
        next: { label: "Ver el viaje", href: `/vida/experiencias/viajes/${t.id}` },
      });
    }
  }
  return out.sort((a, b) => b.priority - a.priority || a.title.localeCompare(b.title));
}

// ---------------------------------------------------------------- equilibrio

export const BALANCE_DIMS = ["rest", "sleep", "movement", "fun", "relationships", "growth", "habits", "money", "home"] as const;
export type BalanceDim = (typeof BALANCE_DIMS)[number];
export const BALANCE_LABEL: Record<BalanceDim, string> = {
  rest: "Descanso y carga",
  sleep: "Sueño",
  movement: "Movimiento",
  fun: "Disfrute",
  relationships: "Vínculos",
  growth: "Aprender",
  habits: "Hábitos",
  money: "Plata",
  home: "Hogar",
};
const DIM_MODULE: Record<BalanceDim, LifeModule> = {
  rest: "plan",
  sleep: "health",
  movement: "health",
  fun: "experiences",
  relationships: "people",
  growth: "learning",
  habits: "habits",
  money: "money",
  home: "home",
};

export type DimScore = { dim: BalanceDim; score: number | null; why: string };
const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));

/** Cada dimensión por separado. Sin el dato mínimo: null y te dice qué falta. */
export function balanceDims(s: LifeSnapshot): DimScore[] {
  const res: DimScore[] = [];
  const add = (dim: BalanceDim, score: number | null, why: string) => res.push({ dim, score: score === null ? null : clamp(score), why });
  for (const dim of BALANCE_DIMS) {
    if (!s.enabled[DIM_MODULE[dim]]) continue;
    switch (dim) {
      case "rest": {
        const w = s.week;
        if (!w || !w.days) add(dim, null, "Hace falta la agenda de la semana.");
        else
          add(
            dim,
            100 - (w.overloaded / w.days) * 100 - w.restBroken * 15,
            `${w.overloaded} de ${w.days} días sobrecargados${w.restBroken ? "; el descanso tiene trabajo" : ""}.`,
          );
        break;
      }
      case "sleep": {
        const h = s.health;
        if (!h || h.sleepAvg === null || h.sleepDays < 5) add(dim, null, "Anotá al menos 5 noches.");
        else {
          const target = h.sleepTarget ?? 8;
          add(
            dim,
            100 - Math.max(0, target - h.sleepAvg) * 30,
            `${h.sleepAvg.toLocaleString("es-AR", { maximumFractionDigits: 1 })} h de promedio contra ${target} h.`,
          );
        }
        break;
      }
      case "movement": {
        const h = s.health;
        if (!h || h.loggedDays28 < 7) add(dim, null, "Anotá actividad o entrenamientos al menos una semana.");
        else {
          const target = h.workoutsTarget ?? 3;
          add(dim, (h.workoutsWeek / target) * 100, `${h.workoutsWeek} entrenamientos en 7 días (objetivo ${target}).`);
        }
        break;
      }
      case "fun": {
        const f = s.fun;
        if (!f || (f.doneLast90 === 0 && f.sinceLastFun === null)) add(dim, null, "Marcá como hecha alguna experiencia.");
        else add(dim, f.doneLast90 >= 6 ? 100 : (f.doneLast90 / 6) * 100, `${f.doneLast90} experiencias en los últimos 90 días.`);
        break;
      }
      case "relationships": {
        const tracked = s.people.filter((p) => p.contactIn !== null);
        if (tracked.length < 2) add(dim, null, "Poné cada cuánto querés hablar con al menos 2 personas.");
        else {
          const ok = tracked.filter((p) => (p.contactIn as number) > 0).length;
          add(dim, (ok / tracked.length) * 100, `${ok} de ${tracked.length} contactos al día.`);
        }
        break;
      }
      case "growth": {
        const l = s.learning;
        const act = l?.skills.filter((k) => k.status === "active") ?? [];
        if (!act.length) add(dim, null, "Agregá una habilidad activa en Aprender.");
        else {
          const recent = act.filter((k) => k.daysSince !== null && k.daysSince <= 14).length;
          add(dim, (recent / act.length) * 100, `${recent} de ${act.length} habilidades practicadas en 14 días.`);
        }
        break;
      }
      case "habits": {
        const hs = s.habits.filter((h) => !h.paused && h.rate30 !== null);
        if (!hs.length) add(dim, null, "Hace falta al menos un hábito con datos.");
        else {
          const avg = hs.reduce((a, h) => a + (h.rate30 as number), 0) / hs.length;
          add(dim, avg * 100, `Cumplimiento promedio de ${pct(avg)} % en 30 días.`);
        }
        break;
      }
      case "money": {
        const sv = s.money?.savings.filter((g) => g.status === "active" && g.pace !== "nodate") ?? [];
        if (!sv.length) add(dim, null, "Hace falta un objetivo de ahorro con fecha.");
        else {
          const ok = sv.filter((g) => g.pace === "ontrack" || g.pace === "done").length;
          add(dim, (ok / sv.length) * 100, `${ok} de ${sv.length} objetivos de ahorro al día.`);
        }
        break;
      }
      case "home": {
        const h = s.home;
        if (!h) add(dim, null, "Sin datos de Hogar.");
        else {
          const issues = h.maintenanceOverdue.length + h.repairsOpen;
          add(
            dim,
            100 - issues * 20,
            issues ? `${h.maintenanceOverdue.length} mantenimientos atrasados y ${h.repairsOpen} reparaciones abiertas.` : "Todo al día.",
          );
        }
        break;
      }
    }
  }
  return res;
}

export type BalanceWeights = Partial<Record<BalanceDim, number>>;

/** Puntaje general: promedio ponderado de las dimensiones CON dato. Con menos de 3, no hay puntaje general. */
export function balanceScore(dims: DimScore[], weights: BalanceWeights = {}, hidden: BalanceDim[] = []) {
  const usable = dims.filter((d) => d.score !== null && !hidden.includes(d.dim) && (weights[d.dim] ?? 1) > 0);
  if (usable.length < 3) return { score: null, used: usable.length, strongest: null, weakest: null };
  const total = usable.reduce((s, d) => s + (weights[d.dim] ?? 1), 0);
  const score = Math.round(usable.reduce((s, d) => s + (d.score as number) * (weights[d.dim] ?? 1), 0) / total);
  const sorted = [...usable].sort((a, b) => (b.score as number) - (a.score as number));
  return { score, used: usable.length, strongest: sorted[0]?.dim ?? null, weakest: sorted.at(-1)?.dim ?? null };
}

// ---------------------------------------------------------------- briefing del día (fase 12)

export type BriefingInput = {
  today: string;
  enabled: Record<LifeModule, boolean>;
  home: {
    maintenance: { id: string; title: string; due: { status: string; text: string } }[];
    warranties: { id: string; name: string; warranty: { text: string } }[];
  } | null;
  experiences: {
    soon: { id: string; title: string; plannedOn: string | null }[];
    nextTrip: { id: string; title: string; daysUntil: number | null } | null;
  } | null;
  health: { checkups: { id: string; title: string; dueOn: string | null }[] } | null;
  opportunity: { key: string; title: string; reason: string; next: { href: string } } | null;
};

export type BriefingItem = { key: string; domain: LifeModule | "opportunity"; text: string; detail: string; href: string };

/**
 * Lo de fuera del trabajo que conviene tener a la vista hoy: mantenimiento que toca, garantías por vencer, salidas
 * de esta semana, el próximo viaje, turnos de salud cercanos y la oportunidad más importante. Respeta los módulos
 * apagados. Como mucho 6 cosas: es un vistazo, no otra lista de pendientes.
 */
export function buildBriefing(b: BriefingInput): BriefingItem[] {
  const out: BriefingItem[] = [];
  const on = (m: LifeModule) => b.enabled[m];
  if (on("health") && b.health) {
    for (const c of b.health.checkups.slice(0, 2)) {
      const d = c.dueOn ? Math.round((Date.parse(c.dueOn) - Date.parse(b.today)) / 86_400_000) : null;
      out.push({
        key: `health.${c.id}`,
        domain: "health",
        text: c.title,
        detail:
          d === null ? "Control pendiente" : d < 0 ? `Atrasado ${-d} ${d === -1 ? "día" : "días"}` : d === 0 ? "Hoy" : `En ${d} ${d === 1 ? "día" : "días"}`,
        href: "/vida/salud",
      });
    }
  }
  if (on("experiences") && b.experiences) {
    for (const e of b.experiences.soon.slice(0, 2)) {
      out.push({
        key: `exp.${e.id}`,
        domain: "experiences",
        text: e.title,
        detail: e.plannedOn === b.today ? "Hoy" : e.plannedOn ? `Planeado para el ${e.plannedOn.slice(8, 10)}/${e.plannedOn.slice(5, 7)}` : "Esta semana",
        href: "/vida/experiencias",
      });
    }
    const t = b.experiences.nextTrip;
    if (t && t.daysUntil !== null && t.daysUntil <= 30) {
      out.push({
        key: `trip.${t.id}`,
        domain: "experiences",
        text: t.title,
        detail: t.daysUntil === 0 ? "El viaje empieza hoy" : `Faltan ${t.daysUntil} ${t.daysUntil === 1 ? "día" : "días"} para el viaje`,
        href: `/vida/experiencias/viajes/${t.id}`,
      });
    }
  }
  if (on("home") && b.home) {
    for (const m of b.home.maintenance.slice(0, 2)) {
      out.push({ key: `home.m.${m.id}`, domain: "home", text: m.title, detail: m.due.text, href: "/vida/hogar" });
    }
    const w = b.home.warranties[0];
    if (w) out.push({ key: `home.w.${w.id}`, domain: "home", text: w.name, detail: w.warranty.text, href: `/vida/hogar/${w.id}` });
  }
  if (b.opportunity && !out.some((x) => b.opportunity?.key.endsWith(x.key.split(".").at(-1) ?? "~"))) {
    out.push({
      key: `opp.${b.opportunity.key}`,
      domain: "opportunity",
      text: b.opportunity.title,
      detail: b.opportunity.reason,
      href: b.opportunity.next.href,
    });
  }
  return out.slice(0, 6);
}

// ---------------------------------------------------------------- revisión semanal de vida (fase 12)

export type WeeklyLifeReview = {
  wins: string[];
  attention: string[];
  question: string;
};

const QUESTION: Record<BalanceDim, string> = {
  rest: "¿Qué vas a sacar de la semana que viene para que entre lo importante sin apretar?",
  sleep: "¿Qué cambiarías a la noche para dormir un poco más?",
  movement: "¿Qué día y a qué hora te movés la semana que viene?",
  fun: "¿Qué cosa que disfrutás vas a hacer la semana que viene?",
  relationships: "¿A quién querés ver o llamar esta semana?",
  growth: "¿Qué vas a aprender o practicar, aunque sean 20 minutos?",
  habits: "¿Qué hábito vas a cuidar primero, y cuál podés soltar?",
  money: "¿Qué gasto o ahorro querés mirar con calma?",
  home: "¿Qué arreglo de la casa te sacarías de encima?",
};

/**
 * Cierre de la semana con tus datos: qué salió bien, qué pide atención y una sola pregunta para la que viene.
 * Sin datos de un módulo, no dice nada de ese módulo. Nada de reproches: es para decidir, no para sentirse mal.
 */
export function weeklyLifeReview(s: LifeSnapshot, balance: { strongest: BalanceDim | null; weakest: BalanceDim | null }): WeeklyLifeReview {
  const wins: string[] = [];
  const attention: string[] = [];
  const on = (m: LifeModule) => s.enabled[m];

  // Primero la carga de la semana que viene: es lo que más se puede cambiar.
  if (on("plan") && s.week) {
    if (s.week.overloaded >= 2) attention.push(`${s.week.overloaded} días de la semana que viene están sobrecargados.`);
    if (s.week.restBroken) attention.push("Tu día de descanso tiene cosas agendadas.");
  }
  if (on("habits")) {
    const solid = s.habits.filter((h) => !h.paused && h.rate30 !== null && h.rate30 >= 0.8);
    if (solid.length) wins.push(`Sostuviste ${solid.length === 1 ? `«${solid[0]?.name}»` : `${solid.length} hábitos`} en el último mes.`);
    const weak = s.habits.filter((h) => !h.paused && h.rate30 !== null && h.rate30 < 0.3);
    if (weak.length >= 2) attention.push(`${weak.length} hábitos casi no se cumplen: quizás sean demasiados a la vez.`);
  }
  if (on("goals")) {
    const ok = s.goals.filter((g) => g.status === "active" && g.onTrack === true);
    if (ok.length) wins.push(`${ok.length === 1 ? "Una meta va" : `${ok.length} metas van`} al día.`);
    const stalled = s.goals.filter((g) => g.status === "active" && g.onTrack !== true && g.daysSinceUpdate >= 21);
    if (stalled[0]) attention.push(`«${stalled[0].title}» no se mueve hace ${stalled[0].daysSinceUpdate} días. ¿Sigue siendo importante?`);
  }
  if (on("journal") && s.journal && s.journal.streak >= 3) wins.push(`Escribiste en el diario ${s.journal.streak} días seguidos.`);
  if (on("health") && s.health) {
    const h = s.health;
    if (h.workoutsTarget !== null && h.workoutsWeek >= h.workoutsTarget) wins.push(`Cumpliste tus ${h.workoutsTarget} entrenamientos de la semana.`);
    if (h.sleepAvg !== null && h.sleepTarget !== null && h.sleepDays >= 5 && h.sleepTarget - h.sleepAvg >= 0.5)
      attention.push(`Dormiste ${h.sleepAvg.toFixed(1).replace(".", ",")} h de promedio, menos que tus ${h.sleepTarget} h.`);
    if (h.checkupsOverdue[0]) attention.push(`Tenés pendiente: ${h.checkupsOverdue[0].title}.`);
  }
  if (on("experiences") && s.fun) {
    if (s.fun.sinceLastFun !== null && s.fun.sinceLastFun <= 7) wins.push("Hiciste algo que disfrutás esta semana.");
    else if (s.fun.sinceLastFun !== null && s.fun.sinceLastFun >= 21)
      attention.push(`Hace ${s.fun.sinceLastFun} días que no hacés algo de tu lista de disfrute.`);
  }
  if (on("home") && s.home?.maintenanceOverdue[0]) attention.push(`En casa está atrasado: ${s.home.maintenanceOverdue[0].title}.`);
  if (balance.strongest) wins.push(`Lo que más te sostiene: ${BALANCE_LABEL[balance.strongest].toLowerCase()}.`);

  const question = balance.weakest ? QUESTION[balance.weakest] : "¿Qué querés que sea distinto la semana que viene?";
  return { wins: wins.slice(0, 5), attention: attention.slice(0, 5), question };
}
