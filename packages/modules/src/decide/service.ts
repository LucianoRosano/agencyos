import {
  addMonths,
  assertCan,
  type Ctx,
  DECISION_FIELDS,
  DECISION_KINDS,
  type DecisionKind,
  evaluateDecision,
  formatDate,
  LP,
  label,
  notFound,
  type ProCon,
  proConScore,
  type ReportDoc,
  todayAR,
  validation,
  withDefaults,
  zCurrency,
  zOptDate,
  zOptText,
} from "@agencyos/core";
import { recordEvent } from "@agencyos/core/events";
import { schema } from "@agencyos/db";
import { and, desc, eq, isNull, lte, ne } from "drizzle-orm";
import { z } from "zod";
import { notify } from "../notifications/notify";
import { assertOwned, getDb, scoped, type Tx } from "../shared/db";
import { reportBrand } from "../shared/report";

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

/** Lee los pros y contras que manda el formulario (JSON en un campo oculto). */
const zPros = z.preprocess(
  (v) => {
    if (typeof v !== "string" || !v.trim()) return [];
    try {
      return JSON.parse(v);
    } catch {
      return "invalid";
    }
  },
  z
    .array(
      z.object({
        text: z.string().trim().min(1).max(200),
        kind: z.enum(["pro", "con"]),
        weight: z.coerce.number().int().min(1).max(3),
      }),
      { error: "Los pros y contras no son válidos" },
    )
    .max(30, "Hasta 30 pros y contras"),
);

export const evalInput = z.object({
  kind: z.enum(DECISION_KINDS, { error: "Elegí qué querés evaluar" }),
  title: z.string({ error: "Poné un nombre" }).trim().min(2, "Poné un nombre (por ejemplo: «Vender plantillas de Canva»)").max(120, "Máximo 120 caracteres"),
  currency: zCurrency,
  pros: zPros,
  notesMd: zOptText(5000),
  clientId: z.preprocess(blank, z.string().uuid().optional()),
  projectId: z.preprocess(blank, z.string().uuid().optional()),
});

/** Los valores de los campos llegan como `in_<clave>`; se guardan como texto, tal cual se escribieron. */
function readInputs(kind: DecisionKind, raw: Record<string, unknown>) {
  const out: Record<string, string> = {};
  for (const f of DECISION_FIELDS[kind]) {
    const v = raw[`in_${f.key}`];
    if (f.check) {
      out[f.key] = v === "on" || v === "true" ? "on" : "";
      continue;
    }
    const s = typeof v === "string" ? v.trim().slice(0, 40) : "";
    if (s && !/^[-\d.,\s$%USus]*$/.test(s)) throw validation(`${f.label}: escribí solo un número`, { [`in_${f.key}`]: "Escribí solo un número" });
    out[f.key] = s;
  }
  return out;
}

async function load(t: Tx | ReturnType<typeof getDb>, ctx: Ctx, id: string) {
  const [row] = await t
    .select()
    .from(schema.decisionEval)
    .where(and(eq(schema.decisionEval.id, id), scoped(schema.decisionEval, ctx)));
  if (!row) throw notFound("Evaluación");
  return row;
}

export async function createEval(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "create", "evaluation");
  const r = (raw ?? {}) as Record<string, unknown>;
  const input = evalInput.parse(r);
  const inputs = readInputs(input.kind, r);
  const verdict = evaluateDecision(input.kind, inputs, input.currency).verdict.level;
  return getDb().transaction(async (t) => {
    await assertOwned(t, ctx, schema.client, input.clientId, "Cliente");
    await assertOwned(t, ctx, schema.project, input.projectId, "Proyecto");
    const [row] = await t
      .insert(schema.decisionEval)
      .values({
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        kind: input.kind,
        title: input.title,
        currency: input.currency,
        inputs,
        pros: input.pros as ProCon[],
        notesMd: input.notesMd ?? null,
        verdict,
        clientId: input.clientId ?? null,
        projectId: input.projectId ?? null,
      })
      .returning();
    if (!row) throw new Error("No se pudo guardar la evaluación");
    await recordEvent(t, ctx, {
      type: "evaluacion.creada",
      entityType: "decision_eval",
      entityId: row.id,
      summary: `Evaluó «${row.title}» (${label(LP.decisionKindShort, row.kind)}): ${label(LP.verdictLevel, verdict)}`,
    });
    return row;
  });
}

export async function updateEval(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "evaluation");
  const r = (raw ?? {}) as Record<string, unknown>;
  const input = evalInput.parse(r);
  const inputs = readInputs(input.kind, r);
  const verdict = evaluateDecision(input.kind, inputs, input.currency).verdict.level;
  return getDb().transaction(async (t) => {
    await load(t, ctx, id);
    await assertOwned(t, ctx, schema.client, input.clientId, "Cliente");
    await assertOwned(t, ctx, schema.project, input.projectId, "Proyecto");
    const [row] = await t
      .update(schema.decisionEval)
      .set({
        kind: input.kind,
        title: input.title,
        currency: input.currency,
        inputs,
        pros: input.pros as ProCon[],
        notesMd: input.notesMd ?? null,
        verdict,
        clientId: input.clientId ?? null,
        projectId: input.projectId ?? null,
      })
      .where(eq(schema.decisionEval.id, id))
      .returning();
    if (!row) throw notFound("Evaluación");
    await recordEvent(t, ctx, {
      type: "evaluacion.actualizada",
      entityType: "decision_eval",
      entityId: id,
      summary: `Actualizó la evaluación «${row.title}»: ${label(LP.verdictLevel, verdict)}`,
    });
    return row;
  });
}

export const choiceInput = z.object({
  choice: z.enum(["pending", "yes", "no"], { error: "Elegí qué decidiste" }),
  reviewOn: zOptDate,
});

/** Registra lo que decidiste y cuándo mirar cómo salió (por defecto, en 3 meses si lo hiciste). */
export async function setChoice(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "evaluation");
  const input = choiceInput.parse(raw);
  const today = todayAR();
  if (input.reviewOn && input.reviewOn < today)
    throw validation("La fecha para revisar tiene que ser hoy o más adelante", { reviewOn: "Elegí hoy o más adelante" });
  return getDb().transaction(async (t) => {
    const before = await load(t, ctx, id);
    const reviewOn = input.choice === "pending" ? null : (input.reviewOn ?? (input.choice === "yes" ? addMonths(today, 3) : null));
    const [row] = await t
      .update(schema.decisionEval)
      .set({
        choice: input.choice,
        decidedOn: input.choice === "pending" ? null : (before.decidedOn ?? today),
        reviewOn,
        reviewNotifiedOn: reviewOn !== before.reviewOn ? null : before.reviewNotifiedOn,
      })
      .where(eq(schema.decisionEval.id, id))
      .returning();
    if (!row) throw notFound("Evaluación");
    await recordEvent(t, ctx, {
      type: "evaluacion.decidida",
      entityType: "decision_eval",
      entityId: id,
      summary: `«${row.title}»: ${label(LP.decisionChoice, row.choice).toLowerCase()}`,
    });
    return row;
  });
}

export const outcomeInput = z.object({
  outcome: z.enum(["better", "as_expected", "worse"], { error: "Elegí cómo salió" }),
  learnedMd: zOptText(5000),
});

/** Cómo salió y qué aprendiste: queda como aprendizaje para las próximas decisiones. */
export async function recordOutcome(ctx: Ctx, id: string, raw: unknown) {
  assertCan(ctx, "update", "evaluation");
  const input = outcomeInput.parse(raw);
  return getDb().transaction(async (t) => {
    const before = await load(t, ctx, id);
    if (before.choice === "pending") throw validation("Primero marcá qué decidiste");
    const [row] = await t
      .update(schema.decisionEval)
      .set({ outcome: input.outcome, learnedMd: input.learnedMd ?? null, reviewedAt: new Date() })
      .where(eq(schema.decisionEval.id, id))
      .returning();
    if (!row) throw notFound("Evaluación");
    await recordEvent(t, ctx, {
      type: "evaluacion.aprendizaje",
      entityType: "decision_eval",
      entityId: id,
      summary: `«${row.title}»: ${label(LP.decisionOutcome, input.outcome).toLowerCase()}`,
    });
    return row;
  });
}

// --- Lecturas ---

export async function listEvals(ctx: Ctx, opts: { kind?: string; status?: "pending" | "decided" | "review" } = {}) {
  assertCan(ctx, "read", "evaluation");
  const today = todayAR();
  const rows = await getDb()
    .select()
    .from(schema.decisionEval)
    .where(
      and(
        scoped(schema.decisionEval, ctx),
        opts.kind && (DECISION_KINDS as readonly string[]).includes(opts.kind) ? eq(schema.decisionEval.kind, opts.kind) : undefined,
        opts.status === "pending" ? eq(schema.decisionEval.choice, "pending") : undefined,
        opts.status === "decided" ? ne(schema.decisionEval.choice, "pending") : undefined,
        opts.status === "review"
          ? and(ne(schema.decisionEval.choice, "pending"), isNull(schema.decisionEval.reviewedAt), lte(schema.decisionEval.reviewOn, today))
          : undefined,
      ),
    )
    .orderBy(desc(schema.decisionEval.updatedAt));
  return rows.map((r) => ({ ...r, result: evaluateDecision(r.kind as DecisionKind, r.inputs, r.currency) }));
}

export async function getEval(ctx: Ctx, id: string) {
  assertCan(ctx, "read", "evaluation");
  const row = await load(getDb(), ctx, id);
  const [client, project] = await Promise.all([
    row.clientId
      ? getDb()
          .select({ id: schema.client.id, name: schema.client.name })
          .from(schema.client)
          .where(and(eq(schema.client.id, row.clientId), eq(schema.client.workspaceId, ctx.workspaceId)))
      : [],
    row.projectId
      ? getDb()
          .select({ id: schema.project.id, name: schema.project.name })
          .from(schema.project)
          .where(and(eq(schema.project.id, row.projectId), eq(schema.project.workspaceId, ctx.workspaceId)))
      : [],
  ]);
  return { ...row, result: evaluateDecision(row.kind as DecisionKind, row.inputs, row.currency), client: client[0] ?? null, project: project[0] ?? null };
}

/** Resumen para aprender: cuántas salieron mejor, igual o peor, y si el veredicto acertó. */
export async function evalLearning(ctx: Ctx) {
  assertCan(ctx, "read", "evaluation");
  const rows = await getDb()
    .select()
    .from(schema.decisionEval)
    .where(and(scoped(schema.decisionEval, ctx), ne(schema.decisionEval.choice, "pending")));
  const reviewed = rows.filter((r) => r.outcome);
  const count = (o: string) => reviewed.filter((r) => r.outcome === o).length;
  return {
    decided: rows.length,
    reviewed: reviewed.length,
    better: count("better"),
    asExpected: count("as_expected"),
    worse: count("worse"),
    lessons: reviewed
      .filter((r) => r.learnedMd)
      .sort((a, b) => (b.reviewedAt?.getTime() ?? 0) - (a.reviewedAt?.getTime() ?? 0))
      .slice(0, 8)
      .map((r) => ({ id: r.id, title: r.title, outcome: r.outcome as string, learned: r.learnedMd as string })),
  };
}

// --- Avisos (worker, todos los días) ---

/** «¿Cómo salió…?»: el día marcado para revisar una decisión tomada. Una vez por fecha. */
export async function decisionsDaily(today = todayAR()) {
  const db = getDb();
  const due = await db
    .select()
    .from(schema.decisionEval)
    .where(
      and(
        isNull(schema.decisionEval.deletedAt),
        ne(schema.decisionEval.choice, "pending"),
        isNull(schema.decisionEval.reviewedAt),
        lte(schema.decisionEval.reviewOn, today),
        isNull(schema.decisionEval.reviewNotifiedOn),
      ),
    );
  let n = 0;
  for (const d of due) {
    const users = await db
      .select({ userId: schema.membership.userId })
      .from(schema.membership)
      .where(
        and(
          eq(schema.membership.workspaceId, d.workspaceId),
          eq(schema.membership.status, "active"),
          d.createdBy ? eq(schema.membership.userId, d.createdBy) : eq(schema.membership.role, "owner"),
        ),
      );
    if (users.length)
      n += await notify({
        workspaceId: d.workspaceId,
        userIds: users.map((u) => u.userId),
        type: "evaluacion.revisar",
        title: `¿Cómo salió «${d.title}»?`,
        body:
          d.choice === "yes"
            ? "Lo hiciste hace un tiempo. Anotá si salió mejor, igual o peor de lo que calculaste: así afinás las próximas."
            : "Decidiste no hacerlo. ¿Fue buena idea? Anotalo para aprender.",
        url: `/conviene/${d.id}?revisar=1`,
        dedupeKey: `eval:review:${d.id}:${d.reviewOn}`,
      });
    await db.update(schema.decisionEval).set({ reviewNotifiedOn: today }).where(eq(schema.decisionEval.id, d.id));
  }
  return n;
}

export { DECISION_FIELDS };

// --- Informe para imprimir ---

/** Documento imprimible de una evaluación: datos cargados, veredicto, cuentas, pros y contras, y lo aprendido. */
export async function evalReportDoc(ctx: Ctx, id: string): Promise<ReportDoc> {
  const e = await getEval(ctx, id);
  const brand = await reportBrand(ctx);
  const fields = DECISION_FIELDS[e.kind as DecisionKind] ?? [];
  const cur = e.currency === "USD" ? "US$" : "$";
  const vals = withDefaults(e.kind as DecisionKind, e.inputs);
  const inputRows = fields
    .filter((f) => (f.check ? true : (vals[f.key] ?? "").trim() !== ""))
    .map((f) => {
      const v = vals[f.key] ?? "";
      if (f.check) return [f.label, v === "on" ? "Sí" : "No"];
      const suffix = f.suffix === "money" ? "" : f.suffix === "%" ? " %" : f.suffix ? ` ${f.suffix}` : "";
      return [f.label, f.suffix === "money" ? `${cur} ${v}` : `${v}${suffix}`];
    });
  const pros = (e.pros ?? []) as ProCon[];
  const score = proConScore(pros);
  const r = e.result;
  const sections: ReportDoc["sections"] = [
    {
      title: `Veredicto: ${r.verdict.title}`,
      blocks: [{ type: "list", items: r.verdict.reasons.map((t) => ({ title: t })) }],
    },
    {
      title: "Las cuentas",
      blocks: [
        {
          type: "table",
          columns: [{ label: "Indicador" }, { label: "Valor", align: "r" }, { label: "Qué significa" }],
          rows: r.metrics.map((m) => [m.label, m.value, m.hint ?? ""]),
        },
      ],
    },
  ];
  if (r.table)
    sections.push({
      title: "Cómo evoluciona",
      blocks: [{ type: "table", columns: r.table.head.map((h, i) => ({ label: h, align: i ? "r" : undefined })), rows: r.table.rows }],
    });
  sections.push({
    title: "Lo que cargaste",
    blocks: [{ type: "table", columns: [{ label: "Dato" }, { label: "Valor", align: "r" }], rows: inputRows, empty: "No cargaste números todavía." }],
  });
  if (pros.length)
    sections.push({
      title: "A favor y en contra",
      blocks: [
        { type: "subtitle", text: `A favor (${score.pro} puntos)` },
        {
          type: "checklist",
          items: pros.filter((p) => p.kind === "pro").map((p) => ({ title: p.text, meta: `peso ${p.weight}` })),
          empty: "Nada anotado a favor.",
        },
        { type: "subtitle", text: `En contra (${score.con} puntos)` },
        {
          type: "checklist",
          items: pros.filter((p) => p.kind === "con").map((p) => ({ title: p.text, meta: `peso ${p.weight}` })),
          empty: "Nada anotado en contra.",
        },
      ],
    });
  if (e.notesMd) sections.push({ title: "Notas", blocks: [{ type: "text", md: e.notesMd }] });
  const decision: ReportDoc["sections"][number]["blocks"] = [
    {
      type: "facts",
      items: [
        { k: "Decisión", v: label(LP.decisionChoice, e.choice), big: false },
        { k: "Decidido el", v: e.decidedOn ? formatDate(e.decidedOn) : "—", big: false },
        { k: "Revisar el", v: e.reviewOn ? formatDate(e.reviewOn) : "—", big: false },
        { k: "Cómo salió", v: e.outcome ? label(LP.decisionOutcome, e.outcome) : "Sin anotar", big: false },
      ],
    },
  ];
  if (e.learnedMd) decision.push({ type: "subtitle", text: "Lo que aprendí" }, { type: "text", md: e.learnedMd });
  else decision.push({ type: "lines", label: "Notas a mano", count: 6 });
  sections.push({ title: "Decisión y aprendizaje", blocks: decision });
  return {
    brand,
    eyebrow: `¿Conviene? · ${label(LP.decisionKind, e.kind)} · ${e.currency}`,
    title: e.title,
    subtitle:
      [e.client?.name ? `Cliente: ${e.client.name}` : null, e.project?.name ? `Proyecto: ${e.project.name}` : null].filter(Boolean).join(" · ") || undefined,
    generatedOn: todayAR(),
    short: `¿Conviene? · ${e.title}`,
    facts: [{ k: "Veredicto", v: r.verdict.title, hl: true }, ...r.metrics.slice(0, 3).map((m) => ({ k: m.label, v: m.value }))],
    sections,
    closing: "Estimación con los números que cargaste: no es asesoramiento financiero. Revisá los supuestos si cambia el contexto (inflación, tasas, precios).",
  };
}
