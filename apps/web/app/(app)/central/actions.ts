"use server";

import { assertCan, type Result } from "@agencyos/core";
import { remember, setMemoryPinned, updateMemory } from "@agencyos/modules/agency/memory";
import { createMission, executeMission, refreshMission, updateMissionPlan } from "@agencyos/modules/agency/missions";
import { createOpportunity, opportunityFromIntel, scanOpportunities, setOpportunityStatus, updateOpportunity } from "@agencyos/modules/agency/opportunities";
import { generateReport, type ReportKind } from "@agencyos/modules/agency/reports";
import { buildDependencyReport } from "@agencyos/modules/evolution/deps";
import {
  addManualImprovement,
  buildWeeklyReport,
  scanImprovements,
  setImprovementStatus,
  syncRadarFromDependencies,
  upsertRadarItem,
} from "@agencyos/modules/evolution/service";
import { collectResearch, createResearch, saveConclusions, synthesizeResearch } from "@agencyos/modules/research/service";
import { moveToTrash, restoreFromTrash } from "@agencyos/modules/trash/service";
import { run } from "@/lib/action";

type S = Result<unknown> | null;
const obj = (fd: FormData) => Object.fromEntries(fd);

// Misiones
/** Crea la misión y la ejecuta enseguida (los motores son rápidos; la IA queda en cola). */
export const askCentralAction = async (_: S, fd: FormData) =>
  run(async (ctx) => {
    const m = await createMission(ctx, obj(fd));
    if (fd.get("plan") === "on") return { id: m.id };
    await executeMission(ctx, m.id);
    return { id: m.id };
  });
export const updatePlanAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateMissionPlan(ctx, id, { agents: fd.getAll("agents").map(String) }));
export const executeMissionAction = async (id: string) => run(async (ctx) => (await executeMission(ctx, id))?.status);
export const refreshMissionAction = async (id: string) => run(async (ctx) => Boolean(await refreshMission(ctx, id)));
export const deleteMissionAction = async (id: string) => run((ctx) => moveToTrash(ctx, "agency_mission", id));
export const restoreMissionAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "agency_mission", id));

// Memoria
export const rememberAction = async (_: S, fd: FormData) => run(async (ctx) => ({ updated: (await remember(ctx, obj(fd), "user")).updated }));
export const updateMemoryAction = async (id: string, _: S, fd: FormData) => run(async (ctx) => ({ updated: Boolean(await updateMemory(ctx, id, obj(fd))) }));
export const pinMemoryAction = async (id: string, pinned: boolean) => run((ctx) => setMemoryPinned(ctx, id, pinned));
export const deleteMemoryAction = async (id: string) => run((ctx) => moveToTrash(ctx, "agency_memory", id));
export const restoreMemoryAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "agency_memory", id));

// Oportunidades
export const createOpportunityAction = async (_: S, fd: FormData) => run((ctx) => createOpportunity(ctx, obj(fd)));
export const updateOpportunityAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateOpportunity(ctx, id, obj(fd)));
export const opportunityStatusAction = async (id: string, status: string) => run((ctx) => setOpportunityStatus(ctx, id, status));
export const scanOpportunitiesAction = async () => run((ctx) => scanOpportunities(ctx));
export const opportunityFromIntelAction = async (intelId: string) => run((ctx) => opportunityFromIntel(ctx, intelId));
export const deleteOpportunityAction = async (id: string) => run((ctx) => moveToTrash(ctx, "agency_opportunity", id));
export const restoreOpportunityAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "agency_opportunity", id));

// Investigaciones
export const createResearchAction = async (_: S, fd: FormData) =>
  run(async (ctx) => {
    const r = await createResearch(ctx, obj(fd));
    await collectResearch(ctx, r.id);
    return { id: r.id };
  });
export const collectResearchAction = async (id: string) => run((ctx) => collectResearch(ctx, id));
export const synthesizeResearchAction = async (id: string) => run(async (ctx) => (await synthesizeResearch(ctx, id)).id);
export const saveConclusionsAction = async (id: string, _: S, fd: FormData) => run((ctx) => saveConclusions(ctx, id, obj(fd)));
export const deleteResearchAction = async (id: string) => run((ctx) => moveToTrash(ctx, "research", id));
export const restoreResearchAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "research", id));

// Informes
export const generateReportAction = async (kind: ReportKind) => run(async (ctx) => (await generateReport(ctx, kind)).id);

// Mejora continua (evolución)
export const scanEvolutionAction = async () => run((ctx) => scanImprovements(ctx));
export const weeklyEvolutionReportAction = async () => run(async (ctx) => ({ period: (await buildWeeklyReport(ctx)).period }));
export const checkDependenciesAction = async () =>
  run(async (ctx) => {
    assertCan(ctx, "update", "agency");
    const r = await buildDependencyReport();
    await syncRadarFromDependencies(ctx);
    await scanImprovements(ctx);
    return r?.summary ?? null;
  });
export const improvementStatusAction = async (id: string, _: S, fd: FormData) => run((ctx) => setImprovementStatus(ctx, { ...obj(fd), id }));
export const addImprovementAction = async (_: S, fd: FormData) => run(async (ctx) => ({ id: (await addManualImprovement(ctx, obj(fd))).id }));
export const upsertRadarAction = async (_: S, fd: FormData) => run(async (ctx) => ({ id: (await upsertRadarItem(ctx, obj(fd))).id }));
export const deleteRadarAction = async (id: string) => run((ctx) => moveToTrash(ctx, "tech_radar_item", id));
export const restoreRadarAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "tech_radar_item", id));
