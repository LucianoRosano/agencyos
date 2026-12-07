"use server";

import type { Result } from "@agencyos/core";
import {
  addIncidentNote,
  createIncident,
  createRisk,
  incidentFromSignal,
  markRiskReviewed,
  saveIncidentPostmortem,
  setIncidentStatus,
  updateRisk,
} from "@agencyos/modules/risk/service";
import { moveToTrash, restoreFromTrash } from "@agencyos/modules/trash/service";
import { run } from "@/lib/action";

type S = Result<unknown> | null;
const obj = (fd: FormData) => Object.fromEntries(fd);

// Riesgos
export const createRiskAction = async (_: S, fd: FormData) => run(async (ctx) => ({ id: (await createRisk(ctx, obj(fd))).id }));
export const updateRiskAction = async (id: string, _: S, fd: FormData) => run(async (ctx) => Boolean(await updateRisk(ctx, id, obj(fd))));
export const reviewRiskAction = async (id: string) => run(async (ctx) => Boolean(await markRiskReviewed(ctx, id)));
export const deleteRiskAction = async (id: string) => run((ctx) => moveToTrash(ctx, "risk", id));
export const restoreRiskAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "risk", id));

// Incidentes
export const createIncidentAction = async (_: S, fd: FormData) => run(async (ctx) => ({ id: (await createIncident(ctx, obj(fd))).id }));
export const incidentFromSignalAction = async (key: string) =>
  run(async (ctx) => {
    const r = await incidentFromSignal(ctx, key);
    return { id: r.id, duplicate: r.duplicate };
  });
export const incidentNoteAction = async (id: string, _: S, fd: FormData) => run(async (ctx) => Boolean(await addIncidentNote(ctx, id, obj(fd))));
export const incidentStatusAction = async (id: string, status: string) => run(async (ctx) => (await setIncidentStatus(ctx, id, status))?.status ?? null);
export const postmortemAction = async (id: string, _: S, fd: FormData) => run(async (ctx) => Boolean(await saveIncidentPostmortem(ctx, id, obj(fd))));
export const deleteIncidentAction = async (id: string) => run((ctx) => moveToTrash(ctx, "incident", id));
export const restoreIncidentAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "incident", id));
