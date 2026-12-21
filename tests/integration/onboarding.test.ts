import { getDb, schema } from "@agencyos/db";
import { completeOnboarding, firstSteps, modulesForProfile, PERSONAL_MODULES, setFirstStepsHidden } from "@agencyos/modules/onboarding/service";
import { OPTIONAL_MODULES, updateWorkspaceSettings } from "@agencyos/modules/settings/service";
import { brandOf } from "@agencyos/modules/shared/brand";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { makeWorkspace } from "./helpers";

const KEYS = new Set(OPTIONAL_MODULES.map((m) => m.key));
const ws = async (id: string) => (await getDb().select().from(schema.workspace).where(eq(schema.workspace.id, id)))[0];

describe("bienvenida: perfiles de uso", () => {
  it("cada perfil devuelve solo claves válidas, sin repetir", () => {
    for (const p of ["agencia", "servicios", "completo"] as const) {
      for (const personal of [false, true]) {
        const mods = modulesForProfile(p, personal);
        expect(new Set(mods).size).toBe(mods.length);
        for (const m of mods) expect(KEYS.has(m)).toBe(true);
      }
    }
  });

  it("lo personal solo se suma si se pide", () => {
    const sinPersonal = modulesForProfile("agencia", false);
    for (const m of PERSONAL_MODULES) expect(sinPersonal).not.toContain(m);
    const conPersonal = modulesForProfile("servicios", true);
    for (const m of PERSONAL_MODULES) expect(conPersonal).toContain(m);
  });

  it("agencia incluye producción web; servicios no", () => {
    expect(modulesForProfile("agencia", false)).toEqual(expect.arrayContaining(["sites", "seo", "assets", "crm", "quotes"]));
    expect(modulesForProfile("servicios", false)).not.toContain("sites");
    expect(modulesForProfile("servicios", false)).toEqual(expect.arrayContaining(["crm", "projects", "quotes", "finance"]));
  });

  it("«quiero ver todo» prende todas las secciones de trabajo", () => {
    const all = modulesForProfile("completo", false);
    for (const m of OPTIONAL_MODULES.filter((x) => x.group !== "personal")) expect(all).toContain(m.key);
  });
});

describe("bienvenida: completar", () => {
  it("guarda el negocio y los módulos sin pisar el resto de la configuración", async () => {
    const ctx = await makeWorkspace();
    await updateWorkspaceSettings(ctx, { agencyName: "Viejo", agencyEmail: "hola@viejo.com", stalledDays: 21, maxActiveProjects: 5 });
    await completeOnboarding(ctx, { agencyName: "Estudio Norte", contactName: "Ana Gómez", agencyPhone: "", profile: "servicios" });
    const w = await ws(ctx.workspaceId);
    expect(w?.name).toBe("Estudio Norte");
    expect(w?.settings.agencyName).toBe("Estudio Norte");
    expect(w?.settings.contactName).toBe("Ana Gómez");
    expect(w?.settings.agencyEmail).toBe("hola@viejo.com"); // no se cargó: queda el anterior
    expect(w?.settings.stalledDays).toBe(21);
    expect(w?.settings.maxActiveProjects).toBe(5);
    expect(w?.settings.onboardedAt).toBeTruthy();
    expect(w?.enabledModules).toEqual(modulesForProfile("servicios", false));
    const brand = await brandOf(ctx.workspaceId);
    expect(brand.name).toBe("Estudio Norte");
    expect(brand.contact).toBe("Ana");
  });

  it("pide nombre del negocio, tu nombre y un perfil", async () => {
    const ctx = await makeWorkspace();
    await expect(completeOnboarding(ctx, { agencyName: "", contactName: "", profile: "" })).rejects.toMatchObject({ name: "ZodError" });
  });

  it("solo el dueño puede hacerlo", async () => {
    const ctx = await makeWorkspace();
    await expect(completeOnboarding({ ...ctx, role: "member" }, { agencyName: "X", contactName: "Y", profile: "agencia" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});

describe("primeros pasos", () => {
  it("se tildan solos con los datos reales y respetan los módulos prendidos", async () => {
    const ctx = await makeWorkspace();
    const before = await firstSteps(ctx);
    expect(before.onboarded).toBe(false);
    expect(before.steps.map((s) => s.key)).toEqual(["negocio", "cliente", "presupuesto", "proyecto", "movimiento", "equipo"]);
    expect(before.done).toBe(0);

    await getDb().insert(schema.client).values({ workspaceId: ctx.workspaceId, name: "Bellezatecnia", status: "prospect" });
    await completeOnboarding(ctx, { agencyName: "Estudio Norte", contactName: "Ana", profile: "servicios" });
    const after = await firstSteps(ctx);
    expect(after.onboarded).toBe(true);
    expect(after.steps.find((s) => s.key === "negocio")?.done).toBe(true);
    expect(after.steps.find((s) => s.key === "cliente")?.done).toBe(true);
    expect(after.steps.find((s) => s.key === "presupuesto")?.done).toBe(false);
    expect(after.done).toBe(2);

    // Sin Finanzas prendido, el paso del movimiento no aparece.
    await getDb()
      .update(schema.workspace)
      .set({ enabledModules: ["crm", "projects"] })
      .where(eq(schema.workspace.id, ctx.workspaceId));
    const small = await firstSteps(ctx);
    expect(small.steps.map((s) => s.key)).toEqual(["negocio", "cliente", "proyecto", "equipo"]);
  });

  it("se puede ocultar y volver a mostrar", async () => {
    const ctx = await makeWorkspace();
    await setFirstStepsHidden(ctx, true);
    expect((await firstSteps(ctx)).hidden).toBe(true);
    await setFirstStepsHidden(ctx, false);
    expect((await firstSteps(ctx)).hidden).toBe(false);
    expect((await ws(ctx.workspaceId))?.settings.firstStepsHiddenAt).toBeUndefined();
  });
});
