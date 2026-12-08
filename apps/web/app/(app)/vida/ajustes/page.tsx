import { can } from "@agencyos/core";
import { minutesText } from "@agencyos/core/lifeplan";
import { getLifeModules } from "@agencyos/modules/life/intel";
import { getFeedback, getLifePrefs, timeUsage } from "@agencyos/modules/life/plan";
import { BlockCard } from "@agencyos/ui";
import { Brain, Clock, Lock, SlidersHorizontal } from "lucide-react";
import { ExportLifeButton, ModulesForm } from "@/components/life/intel-forms";
import { PrefsForm, ResetFeedbackButton } from "@/components/life/plan-forms";
import { LifeHeader, lifeCtx } from "@/components/life/server";

export const metadata = { title: "Ajustes de Vida" };

const SPACE_LABEL: Record<string, string> = { agency: "Agencia", personal: "Personal", study: "Facultad", custom: "Otros" };
const REASON_LABEL: Record<string, string> = {
  overdue: "Vencidas",
  due_today: "Vencen hoy",
  due_soon: "Vencen pronto",
  urgent: "Urgentes",
  postponed: "Muy pospuestas",
  assessment: "Antes de una evaluación",
};

export default async function AjustesPage() {
  const ctx = await lifeCtx();
  const [prefs, fb, time, modules] = await Promise.all([getLifePrefs(ctx), getFeedback(ctx), timeUsage(ctx), getLifeModules(ctx)]);
  const canHealth = can(ctx, "read", "health");
  const answers = Object.values(fb).reduce((s, f) => s + (f?.accepted ?? 0) + (f?.dismissed ?? 0), 0);
  const pct = (x: number) => `${Math.round(x * 100)} %`;

  return (
    <div className="mx-auto max-w-4xl">
      <LifeHeader
        active="ajustes"
        title="Ajustes de Vida"
        description="Cómo es tu día, cuántas prioridades querés y qué aprendió el sistema de tus respuestas."
      />
      <div className="flex flex-col gap-5">
        <BlockCard icon={<SlidersHorizontal />} title="Tu día">
          <PrefsForm key={JSON.stringify(prefs)} prefs={prefs} />
        </BlockCard>

        <BlockCard icon={<Brain />} title="Lo que aprendí de tus respuestas" action={<ResetFeedbackButton count={answers} />}>
          {answers ? (
            <>
              <p className="mb-2 text-[13px] text-text-muted">
                Cuando sumás o descartás una sugerencia, el motivo pesa un poco más o un poco menos la próxima vez (como mucho ±30 %, y con pocas respuestas
                casi no cambia).
              </p>
              <ul className="flex flex-col divide-y divide-border text-[14px]">
                {Object.entries(fb).map(([k, f]) => (
                  <li key={k} className="flex items-center justify-between gap-3 py-2">
                    <span>{REASON_LABEL[k] ?? k}</span>
                    <span className="text-[13px] tabular-nums text-text-muted">
                      {f?.accepted ?? 0} sumadas · {f?.dismissed ?? 0} descartadas
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-[14px] text-text-muted">Todavía nada: en Mi día, sumá o descartá sugerencias y el orden se va ajustando a vos.</p>
          )}
        </BlockCard>

        <BlockCard icon={<Clock />} title="¿En qué se te va el tiempo?">
          {time.totalMinutes ? (
            <>
              <p className="mb-3 text-[13px] text-text-muted">
                Según las horas registradas en las últimas 4 semanas ({minutesText(time.totalMinutes)} en {time.days} días
                {time.previousMinutes ? `; las 4 anteriores, ${minutesText(time.previousMinutes)}` : ""}). Solo cuenta lo que registrás en Horas o con el Modo
                foco.
              </p>
              <ul className="mb-3 flex flex-wrap gap-2 text-[13px]">
                {time.spaces.map((s) => (
                  <li key={s.kind} className="rounded-full border border-border px-3 py-1">
                    {SPACE_LABEL[s.kind] ?? s.kind}: {pct(s.share)}
                  </li>
                ))}
              </ul>
              <ul className="flex flex-col divide-y divide-border text-[14px]">
                {time.top.map((t) => (
                  <li key={t.label} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0 truncate">{t.label}</span>
                    <span className="shrink-0 text-[13px] tabular-nums text-text-muted">
                      {minutesText(t.minutes)} · {pct(t.share)}
                      {t.change !== null && t.change !== 0 ? ` · ${t.change > 0 ? "+" : "−"}${minutesText(Math.abs(t.change))} que antes` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-[14px] text-text-muted">
              No hay horas registradas en las últimas 4 semanas. Si querés saber en qué se te va el tiempo, usá el Modo foco o cargá horas en tus proyectos.
            </p>
          )}
        </BlockCard>

        <BlockCard icon={<Lock />} title="Privacidad">
          <p className="mb-3 text-[13px] text-text-muted">
            Lo que apagás deja de mostrarse en las pestañas y no se usa para sugerencias, tu perfil ni el equilibrio. Tus datos no se borran: si lo volvés a
            prender, está todo como lo dejaste.
          </p>
          <ModulesForm key={JSON.stringify(modules)} enabled={modules} canHealth={canHealth} />
          <div className="mt-5 border-t border-border pt-4">
            <p className="mb-2 text-[14px] font-medium">Tus datos</p>
            <p className="mb-3 text-[13px] text-text-muted">
              Descargá lo personal (hábitos, metas, personas, diario, hogar, experiencias, perfil, plata, aprender, decisiones
              {canHealth ? " y salud" : ""}) en un archivo JSON. Incluye texto íntimo: guardalo en un lugar seguro.
            </p>
            <ExportLifeButton />
          </div>
        </BlockCard>
      </div>
    </div>
  );
}
