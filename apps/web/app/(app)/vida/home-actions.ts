"use server";

import type { Result } from "@agencyos/core";
import {
  addComponents,
  addLink,
  addLog,
  addTool,
  createDiy,
  createItem,
  createMaintenance,
  createRepair,
  doMaintenance,
  removeComponent,
  removeLink,
  removeLog,
  removeTool,
  setDiyStatus,
  setRepairStatus,
  toggleComponent,
  toggleProblem,
  toggleTool,
  undoMaintenance,
  updateDiy,
  updateItem,
  updateMaintenance,
  updateRepair,
} from "@agencyos/modules/life/home";
import { moveToTrash, restoreFromTrash } from "@agencyos/modules/trash/service";
import { run } from "@/lib/action";

type S = Result<unknown> | null;
const fdo = (fd: FormData) => Object.fromEntries(fd);
type Kind = "home_item" | "home_maintenance" | "home_repair" | "diy_project";

export const trashHomeAction = async (kind: Kind, id: string) => run((ctx) => moveToTrash(ctx, kind, id));
export const restoreHomeAction = async (kind: Kind, id: string) => run((ctx) => restoreFromTrash(ctx, kind, id));

// Inventario
export const createItemAction = async (_: S, fd: FormData) => run((ctx) => createItem(ctx, fdo(fd)));
export const updateItemAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateItem(ctx, id, fdo(fd)));

// Mantenimiento
export const createMaintenanceAction = async (_: S, fd: FormData) => run((ctx) => createMaintenance(ctx, fdo(fd)));
export const updateMaintenanceAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateMaintenance(ctx, id, fdo(fd)));
export const doMaintenanceAction = async (id: string) => run((ctx) => doMaintenance(ctx, id));
export const undoMaintenanceAction = async (id: string, previous: { lastDone: string | null; nextDue: string }) =>
  run((ctx) => undoMaintenance(ctx, id, previous));

// Reparaciones
export const createRepairAction = async (_: S, fd: FormData) => run((ctx) => createRepair(ctx, fdo(fd)));
export const updateRepairAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateRepair(ctx, id, fdo(fd)));
export const repairStatusAction = async (id: string, status: "open" | "waiting" | "done") => run((ctx) => setRepairStatus(ctx, id, status));

// Proyectos DIY
export const createDiyAction = async (_: S, fd: FormData) => run((ctx) => createDiy(ctx, fdo(fd)));
export const updateDiyAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateDiy(ctx, id, fdo(fd)));
export const diyStatusAction = async (id: string, status: "idea" | "planning" | "building" | "paused" | "done") => run((ctx) => setDiyStatus(ctx, id, status));
export const addComponentsAction = async (id: string, _: S, fd: FormData) => run((ctx) => addComponents(ctx, id, fdo(fd)));
export const toggleComponentAction = async (id: string, cid: string) => run((ctx) => toggleComponent(ctx, id, cid));
export const removeComponentAction = async (id: string, cid: string) => run((ctx) => removeComponent(ctx, id, cid));
export const addToolAction = async (id: string, _: S, fd: FormData) => run((ctx) => addTool(ctx, id, fdo(fd)));
export const toggleToolAction = async (id: string, tid: string) => run((ctx) => toggleTool(ctx, id, tid));
export const removeToolAction = async (id: string, tid: string) => run((ctx) => removeTool(ctx, id, tid));
export const addLinkAction = async (id: string, _: S, fd: FormData) => run((ctx) => addLink(ctx, id, fdo(fd)));
export const removeLinkAction = async (id: string, lid: string) => run((ctx) => removeLink(ctx, id, lid));
export const addLogAction = async (id: string, _: S, fd: FormData) => run((ctx) => addLog(ctx, id, fdo(fd)));
export const toggleProblemAction = async (id: string, logId: string) => run((ctx) => toggleProblem(ctx, id, logId));
export const removeLogAction = async (id: string, logId: string) => run((ctx) => removeLog(ctx, id, logId));
