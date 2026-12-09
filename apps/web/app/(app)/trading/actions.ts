"use server";

import type { Result } from "@agencyos/core";
import { assertRateLimit } from "@agencyos/modules/shared/rate-limit";
import {
  createFromTemplate,
  createStrategy,
  runBacktestSvc,
  runCompetition,
  saveVersion,
  setStrategyStatus,
  updateStrategyInfo,
} from "@agencyos/modules/trading/lab";
import { listDrawings, listWatchlists, quotes } from "@agencyos/modules/trading/queries";
import {
  addToWatchlist,
  createAlert,
  createDrawing,
  createSuggestedWatchlists,
  createWatchlist,
  deleteImportedSeries,
  removeFromWatchlist,
  renameWatchlist,
  restoreImportedSeries,
  saveIndicatorTemplate,
  saveLayout,
  setDefaultLayout,
  setGroupHidden,
  setKillSwitch,
  setMode,
  setWatchNote,
  toggleAlert,
  updateDrawing,
  updateRiskRules,
} from "@agencyos/modules/trading/service";
import {
  cancelOrder,
  closeManualTrade,
  closePosition,
  closeReplayPosition,
  createAccount,
  createManualTrade,
  finishReplayEvaluated,
  placeOrder,
  placeReplayOrder,
  processAccount,
  startReplay,
  stepReplay,
  updateBrackets,
  updateJournal,
} from "@agencyos/modules/trading/sim";
import { moveToTrash, restoreFromTrash } from "@agencyos/modules/trash/service";
import { run } from "@/lib/action";

type S = Result<unknown> | null;
const obj = (fd: FormData) => Object.fromEntries(fd);
type TrashType =
  | "trading_watchlist"
  | "trading_layout"
  | "trading_drawing"
  | "trading_indicator_template"
  | "trading_strategy"
  | "trading_backtest"
  | "trading_competition"
  | "trading_alert";

// Papelera (con «Deshacer»). Las operaciones del diario nunca se borran.
export const trashTradingAction = async (type: TrashType, id: string) => run((ctx) => moveToTrash(ctx, type, id));
export const restoreTradingAction = async (type: TrashType, id: string) => run((ctx) => restoreFromTrash(ctx, type, id));

// Riesgo y modo (solo una persona: la IA no puede cambiar límites ni el modo).
export const updateRiskRulesAction = async (_: S, fd: FormData) => run((ctx) => updateRiskRules(ctx, obj(fd)));
export const setKillSwitchAction = async (on: boolean) => run((ctx) => setKillSwitch(ctx, on));
export const setModeAction = async (mode: "analysis" | "paper") => run((ctx) => setMode(ctx, mode));

// Listas
export const createWatchlistAction = async (_: S, fd: FormData) => run((ctx) => createWatchlist(ctx, obj(fd)));
export const createSuggestedWatchlistsAction = async () => run((ctx) => createSuggestedWatchlists(ctx));
export const renameWatchlistAction = async (id: string, _: S, fd: FormData) => run((ctx) => renameWatchlist(ctx, id, obj(fd)));
export const addToWatchlistAction = async (watchlistId: string, instrument: string) =>
  run((ctx) => addToWatchlist(ctx, { watchlistId, instrument }), { revalidate: false });
export const removeFromWatchlistAction = async (watchlistId: string, instrument: string) =>
  run((ctx) => removeFromWatchlist(ctx, { watchlistId, instrument }), { revalidate: false });
export const setWatchNoteAction = async (watchlistId: string, instrument: string, note: string) =>
  run((ctx) => setWatchNote(ctx, { watchlistId, instrument, note }), { revalidate: false });

// Terminal: espacios de trabajo, dibujos y plantillas de indicadores
export const saveLayoutAction = async (input: { id?: string; name: string; config: unknown; isDefault?: boolean }) =>
  run((ctx) => saveLayout(ctx, { ...input, config: JSON.stringify(input.config) }), { revalidate: false });
export const setDefaultLayoutAction = async (id: string) => run((ctx) => setDefaultLayout(ctx, id), { revalidate: false });
export const createDrawingAction = async (input: {
  instrument: string;
  tf: string | null;
  kind: string;
  points: unknown;
  style: unknown;
  groupName?: string;
  label?: string;
}) => run((ctx) => createDrawing(ctx, { ...input, points: JSON.stringify(input.points), style: JSON.stringify(input.style ?? {}) }), { revalidate: false });
export const updateDrawingAction = async (id: string, input: { points?: unknown; style?: unknown; hidden?: boolean; groupName?: string; label?: string }) =>
  run(
    (ctx) =>
      updateDrawing(ctx, id, {
        ...input,
        points: input.points === undefined ? undefined : JSON.stringify(input.points),
        style: input.style === undefined ? undefined : JSON.stringify(input.style),
      }),
    { revalidate: false },
  );
export const setGroupHiddenAction = async (instrument: string, groupName: string, hidden: boolean) =>
  run((ctx) => setGroupHidden(ctx, { instrument, groupName, hidden }), { revalidate: false });
export const trashDrawingAction = async (id: string) => run((ctx) => moveToTrash(ctx, "trading_drawing", id), { revalidate: false });
export const restoreDrawingAction = async (id: string) => run((ctx) => restoreFromTrash(ctx, "trading_drawing", id), { revalidate: false });
export const saveIndicatorTemplateAction = async (name: string, indicators: unknown) =>
  run((ctx) => saveIndicatorTemplate(ctx, { name, indicators: JSON.stringify(indicators) }), { revalidate: false });

// Alertas
export const createAlertAction = async (_: S, fd: FormData) => run((ctx) => createAlert(ctx, obj(fd)));
export const createAlertDirectAction = async (input: Record<string, unknown>) => run((ctx) => createAlert(ctx, input));
export const toggleAlertAction = async (id: string, active: boolean) => run((ctx) => toggleAlert(ctx, id, active));

// Datos
export const deleteSeriesAction = async (id: string) => run((ctx) => deleteImportedSeries(ctx, id));
export const restoreSeriesAction = async (id: string) => run((ctx) => restoreImportedSeries(ctx, id));

// Estrategias, pruebas y arena
export const createStrategyAction = async (_: S, fd: FormData) => run((ctx) => createStrategy(ctx, obj(fd)));
export const createFromTemplateAction = async (_: S, fd: FormData) => run((ctx) => createFromTemplate(ctx, obj(fd)));
export const saveVersionAction = async (id: string, _: S, fd: FormData) => run((ctx) => saveVersion(ctx, id, obj(fd)));
export const updateStrategyInfoAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateStrategyInfo(ctx, id, obj(fd)));
export const setStrategyStatusAction = async (id: string, status: string) => run((ctx) => setStrategyStatus(ctx, id, status));
export const runBacktestAction = async (_: S, fd: FormData) =>
  run(async (ctx) => {
    await assertRateLimit(`trading-bt:${ctx.workspaceId}`, { name: "trading-bt", max: 12, windowSec: 60 });
    return runBacktestSvc(ctx, obj(fd));
  });
export const runCompetitionAction = async (_: S, fd: FormData) =>
  run(async (ctx) => {
    await assertRateLimit(`trading-arena:${ctx.workspaceId}`, { name: "trading-arena", max: 4, windowSec: 60 });
    return runCompetition(ctx, { ...obj(fd), strategyIds: fd.getAll("strategyIds").join(",") });
  });

// Papel
export const createAccountAction = async (_: S, fd: FormData) => run((ctx) => createAccount(ctx, obj(fd), "paper"));
export const placeOrderAction = async (_: S, fd: FormData) =>
  run(async (ctx) => {
    await assertRateLimit(`trading-order:${ctx.workspaceId}`, { name: "trading-order", max: 30, windowSec: 60 });
    return placeOrder(ctx, obj(fd));
  });
export const cancelOrderAction = async (id: string) => run((ctx) => cancelOrder(ctx, id));
export const updateBracketsAction = async (id: string, _: S, fd: FormData) => run((ctx) => updateBrackets(ctx, id, obj(fd)));
export const closePositionAction = async (id: string) => run((ctx) => closePosition(ctx, id));
export const processAccountAction = async (id: string) => run((ctx) => processAccount(ctx, id));

// Diario
export const updateJournalAction = async (id: string, _: S, fd: FormData) =>
  run((ctx) => updateJournal(ctx, id, { ...obj(fd), mistakes: fd.getAll("mistakes").join("|") }));
export const createManualTradeAction = async (_: S, fd: FormData) =>
  run((ctx) => createManualTrade(ctx, { ...obj(fd), mistakes: fd.getAll("mistakes").join("|") }));
export const closeManualTradeAction = async (id: string, _: S, fd: FormData) => run((ctx) => closeManualTrade(ctx, id, obj(fd)));

// Repaso
export const startReplayAction = async (_: S, fd: FormData) => run((ctx) => startReplay(ctx, obj(fd)));
export const stepReplayAction = async (id: string, n: number) => run((ctx) => stepReplay(ctx, id, n));
export const placeReplayOrderAction = async (id: string, _: S, fd: FormData) => run((ctx) => placeReplayOrder(ctx, id, obj(fd)));
export const closeReplayPositionAction = async (id: string, tradeId: string) => run((ctx) => closeReplayPosition(ctx, id, tradeId));
export const finishReplayAction = async (id: string) => run((ctx) => finishReplayEvaluated(ctx, id));

// Lecturas para el terminal (sin revalidar la página)
export const listDrawingsAction = async (instrument: string) => run((ctx) => listDrawings(ctx, instrument), { revalidate: false });
export const listWatchlistsAction = async () => run((ctx) => listWatchlists(ctx), { revalidate: false });
export const quotesAction = async (keys: string[]) => run((ctx) => quotes(ctx, keys.slice(0, 60)), { revalidate: false });
