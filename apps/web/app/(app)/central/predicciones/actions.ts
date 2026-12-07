"use server";

import { FORECAST_SUBJECTS, type ForecastSubject, saveVentureForecast } from "@agencyos/modules/forecast/service";
import { run } from "@/lib/action";

export const saveForecastAction = async (ventureId: string, subject: string, horizon: number) =>
  run(async (ctx) => {
    const s = (FORECAST_SUBJECTS as readonly string[]).includes(subject) ? (subject as ForecastSubject) : "venture_sales";
    const r = await saveVentureForecast(ctx, ventureId, s, { horizon: Math.max(1, Math.min(6, Math.round(horizon) || 3)) });
    return { saved: Boolean(r) };
  });
