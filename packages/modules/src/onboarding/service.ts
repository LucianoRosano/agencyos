import { assertCan, type Ctx, notFound, zBool, zEmail, zOptText, zPhone, zRequired, zUrl } from "@agencyos/core";
import { audit } from "@agencyos/core/events";
import { schema } from "@agencyos/db";
import { count, eq } from "drizzle-orm";
import { z } from "zod";
import { OPTIONAL_MODULES } from "../settings/service";
import { getDb, scoped } from "../shared/db";

/**
 * Bienvenida guiada (vuelta 24): quien compra AGENCYOS carga su negocio y elige cómo lo va a usar.
 * Un perfil es solo un punto de partida: cualquier módulo se prende o apaga después en Configuración → Módulos.
 */
export const USAGE_PROFILES = [
  {
    key: "agencia",
    label: "Agencia o estudio web",
    description: "Hacés sitios, tiendas, SEO o mantenimiento para clientes.",
    modules: [
      "inbox",
      "crm",
      "projects",
      "quotes",
      "finance",
      "calendar",
      "review",
      "business",
      "reports",
      "decide",
      "sites",
      "assets",
      "seo",
      "library",
      "notes",
      "brain",
      "ai",
      "automations",
    ],
  },
  {
    key: "servicios",
    label: "Servicios profesionales o freelance",
    description: "Diseño, consultoría, marketing, contabilidad u otro servicio por proyecto.",
    modules: ["inbox", "crm", "projects", "quotes", "finance", "calendar", "review", "business", "reports", "decide", "library", "notes", "brain", "ai"],
  },
  {
    key: "completo",
    label: "Quiero ver todo",
    description: "Prende todas las secciones de trabajo. Después apagás lo que no uses.",
    modules: OPTIONAL_MODULES.filter((m) => m.group !== "personal").map((m) => m.key),
  },
] as const;

/** Lo personal (inversiones, trading, divisas, vida, facultad): solo lo ve el dueño. */
export const PERSONAL_MODULES = ["invest", "trading", "fx", "life", "study"] as const;

export type UsageProfile = (typeof USAGE_PROFILES)[number]["key"];

export const onboardingInput = z.object({
  agencyName: zRequired(120, "El nombre del negocio"),
  agencyTagline: zOptText(80),
  contactName: zRequired(80, "Tu nombre"),
  agencyEmail: zEmail,
  agencyPhone: zPhone,
  agencyCity: zOptText(120),
  agencyWebsite: zUrl,
  profile: z.enum(["agencia", "servicios", "completo"], { message: "Elegí cómo vas a usar AGENCYOS" }),
  personal: zBool.default(false),
});

/** Módulos que corresponden a un perfil (+ lo personal si se pidió). Sin duplicados y solo claves válidas. */
export function modulesForProfile(profile: UsageProfile, personal: boolean): string[] {
  const base = USAGE_PROFILES.find((p) => p.key === profile)?.modules ?? [];
  const all = new Set<string>([...base, ...(personal ? PERSONAL_MODULES : [])]);
  return OPTIONAL_MODULES.map((m) => m.key).filter((k) => all.has(k));
}

/** Guarda los datos del negocio y los módulos elegidos. Solo pisa lo que se cargó; lo demás de la configuración queda igual. */
export async function completeOnboarding(ctx: Ctx, raw: unknown) {
  assertCan(ctx, "manage", "settings");
  const input = onboardingInput.parse(raw);
  const { profile, personal, ...biz } = input;
  const modules = modulesForProfile(profile, personal);
  return getDb().transaction(async (t) => {
    const [before] = await t.select().from(schema.workspace).where(eq(schema.workspace.id, ctx.workspaceId));
    if (!before) throw notFound("El workspace");
    const filled = Object.fromEntries(Object.entries(biz).filter(([, v]) => v !== undefined && v !== ""));
    const settings = { ...before.settings, ...filled, onboardedAt: new Date().toISOString() };
    const [row] = await t
      .update(schema.workspace)
      .set({ settings, enabledModules: modules, name: input.agencyName, updatedAt: new Date() })
      .where(eq(schema.workspace.id, ctx.workspaceId))
      .returning();
    await audit(t, ctx, {
      action: "workspace.onboarded",
      targetType: "workspace",
      targetId: ctx.workspaceId,
      before: { settings: before.settings, modules: before.enabledModules },
      after: { settings, modules, profile, personal },
    });
    return row;
  });
}

/** Oculta la tarjeta «Primeros pasos» de Hoy (se puede volver a ver desde Ayuda). */
export async function setFirstStepsHidden(ctx: Ctx, hidden: boolean) {
  assertCan(ctx, "manage", "settings");
  return getDb().transaction(async (t) => {
    const [before] = await t.select({ settings: schema.workspace.settings }).from(schema.workspace).where(eq(schema.workspace.id, ctx.workspaceId));
    if (!before) throw notFound("El workspace");
    const { firstStepsHiddenAt: _drop, ...rest } = before.settings;
    const settings = hidden ? { ...rest, firstStepsHiddenAt: new Date().toISOString() } : rest;
    await t.update(schema.workspace).set({ settings, updatedAt: new Date() }).where(eq(schema.workspace.id, ctx.workspaceId));
    await audit(t, ctx, {
      action: hidden ? "workspace.first_steps_hidden" : "workspace.first_steps_shown",
      targetType: "workspace",
      targetId: ctx.workspaceId,
    });
    return { hidden };
  });
}

export type FirstStep = { key: string; title: string; detail: string; href: string; done: boolean };

/**
 * «Primeros pasos»: cada paso se marca solo, mirando los datos reales (no hay casillas para tildar a mano).
 * Solo incluye pasos de módulos prendidos.
 */
export async function firstSteps(ctx: Ctx): Promise<{ steps: FirstStep[]; done: number; total: number; hidden: boolean; onboarded: boolean }> {
  assertCan(ctx, "manage", "settings");
  const db = getDb();
  const [w] = await db.select().from(schema.workspace).where(eq(schema.workspace.id, ctx.workspaceId));
  if (!w) throw notFound("El workspace");
  const on = (m: string) => w.enabledModules.includes(m);
  const any = async (q: Promise<{ n: number }[]>) => ((await q)[0]?.n ?? 0) > 0;
  const all = { withArchived: true };
  const [clients, projects, quotes, moves, invites, others] = await Promise.all([
    on("crm")
      ? any(
          db
            .select({ n: count() })
            .from(schema.client)
            .where(scoped(schema.client, ctx, all)),
        )
      : false,
    on("projects")
      ? any(
          db
            .select({ n: count() })
            .from(schema.project)
            .where(scoped(schema.project, ctx, all)),
        )
      : false,
    on("quotes")
      ? any(
          db
            .select({ n: count() })
            .from(schema.quote)
            .where(scoped(schema.quote, ctx, all)),
        )
      : false,
    on("finance")
      ? any(
          db
            .select({ n: count() })
            .from(schema.transaction)
            .where(scoped(schema.transaction, ctx, all)),
        )
      : false,
    db
      .select({ n: count() })
      .from(schema.invitation)
      .where(eq(schema.invitation.workspaceId, ctx.workspaceId))
      .then((r) => r[0]?.n ?? 0),
    db
      .select({ n: count() })
      .from(schema.membership)
      .where(eq(schema.membership.workspaceId, ctx.workspaceId))
      .then((r) => r[0]?.n ?? 0),
  ]);
  const s = w.settings;
  const steps: FirstStep[] = [
    {
      key: "negocio",
      title: "Contanos de tu negocio",
      detail: "Nombre, contacto y qué secciones vas a usar. Es lo que ven tus clientes.",
      href: "/bienvenida",
      done: Boolean(s.onboardedAt),
    },
  ];
  if (on("crm"))
    steps.push({ key: "cliente", title: "Cargá tu primer cliente", detail: "Con su contacto y WhatsApp.", href: "/crm/clientes/nuevo", done: clients });
  if (on("quotes"))
    steps.push({
      key: "presupuesto",
      title: "Armá un presupuesto",
      detail: "Sale en PDF con tu marca y el cliente lo acepta en línea.",
      href: "/presupuestos/nuevo",
      done: quotes,
    });
  if (on("projects"))
    steps.push({
      key: "proyecto",
      title: "Arrancá un proyecto",
      detail: "Con plantilla, etapas y la primera tarea.",
      href: "/proyectos/nuevo",
      done: projects,
    });
  if (on("finance"))
    steps.push({
      key: "movimiento",
      title: "Registrá un cobro o un gasto",
      detail: "Para que Negocio y Finanzas muestren tus números.",
      href: "/finanzas/movimientos?nuevo=1",
      done: moves,
    });
  steps.push({
    key: "equipo",
    title: "Sumá a alguien",
    detail: "Un colaborador o un cliente al portal (opcional).",
    href: "/configuracion/usuarios",
    done: invites > 0 || others > 1,
  });
  const done = steps.filter((x) => x.done).length;
  return { steps, done, total: steps.length, hidden: Boolean(s.firstStepsHiddenAt), onboarded: Boolean(s.onboardedAt) };
}
