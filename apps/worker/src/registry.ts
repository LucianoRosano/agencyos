import { purgeExpiredMemory } from "@agencyos/modules/agency/memory";
import { refreshQueuedMissions } from "@agencyos/modules/agency/missions";
import { scanAllOpportunities } from "@agencyos/modules/agency/opportunities";
import { purgeJobRuns } from "@agencyos/modules/agency/queries";
import { generateAllReports } from "@agencyos/modules/agency/reports";
import { processAgentRuns } from "@agencyos/modules/ai/jobs";
import { automationsTick } from "@agencyos/modules/automations/jobs";
import { dailyBackups } from "@agencyos/modules/backups/service";
import { indexPending } from "@agencyos/modules/brain/knowledge";
import { decisionsDaily } from "@agencyos/modules/decide/service";
import { evolutionDaily, evolutionWeekly } from "@agencyos/modules/evolution/jobs";
import { refreshFxHistory } from "@agencyos/modules/fx/history";
import { fxAfterRefresh } from "@agencyos/modules/fx/jobs";
import { refreshFxRates } from "@agencyos/modules/fx/service";
import { refreshAllIntel } from "@agencyos/modules/intel/service";
import { investDaily } from "@agencyos/modules/invest/alerts";
import { refreshInvestPrices } from "@agencyos/modules/invest/prices";
import { dailySnapshots } from "@agencyos/modules/invest/snapshots";
import { weeklyInvestSummaries } from "@agencyos/modules/invest/weekly";
import { cleanupOrphanFiles } from "@agencyos/modules/library/jobs";
import { lifeEvening, lifeMorning } from "@agencyos/modules/life/jobs";
import { refreshMarketHistory, refreshMarketLive } from "@agencyos/modules/market/jobs";
import { purgeUptimeChecks, runDailyMonitoring, runUptimeChecks } from "@agencyos/modules/monitoring/jobs";
import { awarenessDaily } from "@agencyos/modules/notifications/awareness";
import { digests, reminderAlerts, taskTimeReminders } from "@agencyos/modules/notifications/jobs";
import { flushDeferred, purgeNotifications, wakeSnoozed } from "@agencyos/modules/notifications/service";
import { monitoringAlerts, objectivesDaily, saveMonthlyForecasts } from "@agencyos/modules/objectives/jobs";
import { reposDailySync, reposExecutePlans } from "@agencyos/modules/repos/jobs";
import { issueDueRetainers } from "@agencyos/modules/retainers/service";
import { dailySeoSchedules, processQueuedAudits } from "@agencyos/modules/seo/jobs";
import { purgeRateLimits } from "@agencyos/modules/shared/rate-limit";
import { generateWeeklyReports } from "@agencyos/modules/shop/report";
import { refreshStrategySignals } from "@agencyos/modules/strategy/jobs";
import { tradingAlerts, tradingCotWeekly, tradingDaily, tradingNews, tradingPaper, tradingQuality } from "@agencyos/modules/trading/jobs";
import { syncAllWoo } from "@agencyos/modules/ventures/service";
import { dailyDueDates, dispatchOutbox, purge } from "./jobs";

/**
 * Registro de trabajos del worker. Cada módulo agrega los suyos acá (una línea por job).
 * cron en zona America/Buenos_Aires.
 */
// - `exclusive` (default true): con varios workers, solo uno lo corre a la vez (lease en job_lease; ver runtime.ts).
// - `leaseMs`: TTL del lease (se renueva mientras corre; vence solo si el proceso muere). Default 5 min.
export type Job = { name: string; cron: string; run: () => Promise<unknown>; quiet?: boolean; exclusive?: boolean; leaseMs?: number };

export const JOBS: Job[] = [
  { name: "outbox-dispatch", cron: "* * * * *", run: () => dispatchOutbox(), quiet: true, leaseMs: 2 * 60_000 },
  { name: "heartbeat", cron: "*/5 * * * *", run: async () => true, quiet: true, exclusive: false },
  { name: "daily-due-dates", cron: "5 6 * * *", run: () => dailyDueDates() },
  // Avisos: resúmenes a la hora de cada persona (cada hora), vencimientos agendados, tareas con hora,
  // pospuestos que vuelven y lo que quedó en pausa por el horario de descanso.
  { name: "notify-digests", cron: "1 * * * *", run: () => digests() },
  { name: "notify-reminders", cron: "5 9 * * *", run: () => reminderAlerts() },
  { name: "notify-task-time", cron: "*/5 * * * *", run: () => taskTimeReminders(), quiet: true },
  { name: "notify-wake", cron: "*/5 * * * *", run: async () => ({ woke: await wakeSnoozed(), flushed: await flushDeferred() }), quiet: true },
  { name: "notify-purge", cron: "50 4 * * *", run: () => purgeNotifications() },
  { name: "trash-purge", cron: "30 4 * * *", run: () => purge() },
  // Copia de seguridad de la app (cifrada, con retención 7/4/12), antes de que la papelera purgue nada.
  { name: "backups-daily", cron: "10 3 * * *", run: () => dailyBackups(), leaseMs: 30 * 60_000 },
  { name: "rate-limit-purge", cron: "40 4 * * *", run: () => purgeRateLimits() },
  // — módulos de la segunda vuelta: agregar debajo —
  // SaaS para comercios: reporte semanal de cada comercio (lunes 7:10).
  { name: "shop-weekly-reports", cron: "10 7 * * 1", run: () => generateWeeklyReports() },
  { name: "retainers-issue", cron: "5 6 * * *", run: () => issueDueRetainers() },
  // Cotización del dólar (DolarAPI, pública y gratis): durante el horario del mercado y una vez a la noche.
  // Después de cada actualización: alertas de cada persona y aviso si un dólar se mueve 3 % o más en el día.
  { name: "fx-rates", cron: "20 10,12,14,16,19,23 * * *", run: async () => ({ ...(await refreshFxRates()), ...(await fxAfterRefresh()) }) },
  // Divisas: cierre de cada dólar, inflación, riesgo país, plazo fijo y monedas del mundo (argentinadatos y BCE, gratis).
  { name: "fx-history", cron: "35 10 * * *", run: () => refreshFxHistory() },
  // Inversiones: precios automáticos (CoinGecko y data912, gratis) cada 30 minutos; alertas al guardar cada precio.
  { name: "invest-prices", cron: "7,37 * * * *", run: () => refreshInvestPrices(), quiet: true },
  // Aportes periódicos que tocan hoy y fechas de revisión de cada plan (9:10).
  // Mercado: historial de ≈ 2 años del panel líder, las acciones más seguidas de EE. UU., sectores, VIX, tasa a 10 años,
  // Bitcoin y Ether, miedo y codicia cripto (data912, Yahoo, CoinGecko y alternative.me, gratis); completa el historial de
  // cada activo y calcula el indicador (avisa si algo que tenés o seguís cambia de tendencia). Precio en vivo en la rueda.
  { name: "market-history", cron: "25 8 * * *", run: () => refreshMarketHistory(), leaseMs: 15 * 60_000 },
  { name: "market-live", cron: "12,42 12-18 * * 1-5", run: () => refreshMarketLive(), quiet: true },
  { name: "invest-daily", cron: "10 9 * * *", run: () => investDaily() },
  // Foto de la cartera al cierre del día (después de la última actualización de precios de las 23:37).
  { name: "invest-snapshot", cron: "45 23 * * *", run: () => dailySnapshots() },
  { name: "invest-weekly", cron: "20 10 * * 6", run: () => weeklyInvestSummaries() },
  // Estrategias que seguís: qué dicen con el último cierre (después de la bolsa y a la mañana, para cripto).
  { name: "strategy-signals", cron: "55 18 * * 1-5", run: () => refreshStrategySignals() },
  { name: "strategy-signals-morning", cron: "50 8 * * *", run: () => refreshStrategySignals() },
  // Vida: cumpleaños, a quién llamar (lunes), metas para revisar y presupuesto (9:15); hábitos que faltan (20:30).
  { name: "life-morning", cron: "15 9 * * *", run: () => lifeMorning() },
  { name: "life-evening", cron: "30 20 * * *", run: () => lifeEvening() },
  // ¿Conviene?: el día marcado para revisar cómo salió cada decisión (9:20).
  { name: "awareness-daily", cron: "40 8 * * *", run: () => awarenessDaily() },
  { name: "decisions-daily", cron: "20 9 * * *", run: () => decisionsDaily() },
  { name: "library-orphans", cron: "45 4 * * *", run: () => cleanupOrphanFiles() },
  { name: "monitoring-uptime", cron: "*/5 * * * *", run: () => runUptimeChecks(), quiet: true },
  { name: "monitoring-daily", cron: "15 6 * * *", run: () => runDailyMonitoring() },
  { name: "monitoring-purge", cron: "45 4 * * *", run: () => purgeUptimeChecks(90) },
  // SEO (M07): la cola es la tabla seo_audit (status queued); cada minuto se procesan de a una. Programadas: diario 3:20.
  { name: "seo-audit", cron: "* * * * *", run: () => processQueuedAudits(), quiet: true },
  { name: "seo-schedules", cron: "20 3 * * *", run: () => dailySeoSchedules() },
  { name: "automations-tick", cron: "* * * * *", run: () => automationsTick(), quiet: true },
  // Cerebro inteligente: indexa notas, documentos, decisiones y conversaciones nuevas o cambiadas.
  { name: "brain-index", cron: "* * * * *", run: () => indexPending({ limit: 40 }), quiet: true, leaseMs: 2 * 60_000 },
  { name: "repos-execute-plans", cron: "* * * * *", run: () => reposExecutePlans(), quiet: true },
  { name: "repos-daily-sync", cron: "0 4 * * *", run: () => reposDailySync() },
  // Central de inteligencia (docs/20): fuentes públicas, tiendas, oportunidades, informes y limpieza.
  { name: "intel-refresh", cron: "5 7,15 * * *", run: () => refreshAllIntel(), leaseMs: 15 * 60_000 },
  { name: "ventures-woo-sync", cron: "30 6 * * *", run: () => syncAllWoo(), leaseMs: 15 * 60_000 },
  { name: "opportunities-scan", cron: "50 7 * * *", run: () => scanAllOpportunities() },
  { name: "central-daily-report", cron: "20 8 * * *", run: () => generateAllReports("daily"), leaseMs: 10 * 60_000 },
  { name: "central-weekly-report", cron: "30 8 * * 1", run: () => generateAllReports("weekly"), leaseMs: 10 * 60_000 },
  { name: "central-monthly-report", cron: "40 8 1 * *", run: () => generateAllReports("monthly"), leaseMs: 10 * 60_000 },
  { name: "central-missions-refresh", cron: "*/2 * * * *", run: () => refreshQueuedMissions(), quiet: true },
  { name: "memory-purge", cron: "55 4 * * *", run: () => purgeExpiredMemory() },
  // Ecosistema 3.0 (docs/21): objetivos (nivel 4+ avanzan solos, con tope), monitoreo y pronósticos guardados.
  { name: "objectives-daily", cron: "10 8 * * *", run: () => objectivesDaily(), leaseMs: 10 * 60_000 },
  { name: "monitoring-alerts", cron: "25 7,13,19 * * *", run: () => monitoringAlerts() },
  { name: "forecasts-monthly", cron: "10 7 2 * *", run: () => saveMonthlyForecasts(), leaseMs: 10 * 60_000 },
  { name: "job-run-purge", cron: "5 5 * * *", run: () => purgeJobRuns() },
  // Trading (docs/TRADING_ENGINE.md): solo lectura de fuentes públicas y simulación; nunca envía órdenes reales.
  // Alertas y papel cada 5 minutos (con velas cerradas; Binance se actualiza al leer). BCE/FRED/macro después del
  // fijado del BCE (≈ 12:00 AR) y a la noche; COT los sábados; noticias oficiales cada hora; calidad de datos a la madrugada.
  { name: "trading-alerts", cron: "*/5 * * * *", run: () => tradingAlerts(), quiet: true, leaseMs: 4 * 60_000 },
  { name: "trading-paper", cron: "1-59/5 * * * *", run: () => tradingPaper(), quiet: true, leaseMs: 4 * 60_000 },
  { name: "trading-daily", cron: "20 13,22 * * *", run: () => tradingDaily(), leaseMs: 10 * 60_000 },
  { name: "trading-cot", cron: "15 9 * * 6", run: () => tradingCotWeekly(), leaseMs: 10 * 60_000 },
  { name: "trading-news", cron: "17 * * * *", run: () => tradingNews(), quiet: true },
  { name: "trading-quality", cron: "35 5 * * *", run: () => tradingQuality(), leaseMs: 20 * 60_000 },
  { name: "evolution-daily", cron: "40 6 * * *", run: () => evolutionDaily(), leaseMs: 10 * 60_000 },
  { name: "evolution-weekly", cron: "10 7 * * 1", run: () => evolutionWeekly(), leaseMs: 20 * 60_000 },
  { name: "ai-agent-runs", cron: "* * * * *", run: () => processAgentRuns({ maxMs: 50_000, pollMs: 3_000 }), quiet: true, leaseMs: 2 * 60_000 },
];
