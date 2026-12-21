import { storageUsage } from "@agencyos/modules/library/queries";
import { Card, SectionLabel } from "@agencyos/ui";
import { TargetRateForm } from "@/components/time/target-rate-form";
import { requireCtx } from "@/lib/session";
import { WorkspaceForm } from "./workspace-form";

export const metadata = { title: "Tu negocio · Configuración" };

export default async function WorkspacePage() {
  const ctx = await requireCtx();
  const usage = await storageUsage(ctx).catch(() => null);
  const st = ctx.workspace.settings as { targetHourlyRate?: string; targetHourlyCurrency?: string };
  return (
    <div className="flex flex-col gap-5">
      <Card className="p-5">
        <SectionLabel className="mb-1">Tu negocio</SectionLabel>
        <p className="mb-4 text-[13px] text-text-muted">
          Así aparecés frente a tus clientes en presupuestos, constancias, informes y el portal. El sistema se llama AGENCYOS; hacia afuera la marca es la tuya.
        </p>
        <WorkspaceForm s={ctx.workspace.settings} usedMb={usage ? Math.ceil(usage.used / 1024 / 1024) : undefined} />
      </Card>
      <Card className="p-5">
        <SectionLabel className="mb-1">Rentabilidad por hora</SectionLabel>
        <p className="mb-4 text-[13px] text-text-muted">
          Con las horas registradas se calcula la tarifa efectiva (cobrado ÷ horas) de cada proyecto y cliente. Si definís un objetivo, se marca si estás por
          encima o por debajo.
        </p>
        <TargetRateForm amount={st.targetHourlyRate?.replace(/\.00$/, "") ?? ""} currency={st.targetHourlyCurrency ?? "ARS"} />
      </Card>
    </div>
  );
}
