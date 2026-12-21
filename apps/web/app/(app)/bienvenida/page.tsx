import { PERSONAL_MODULES, USAGE_PROFILES } from "@agencyos/modules/onboarding/service";
import { Card, PageHeader } from "@agencyos/ui";
import { redirect } from "next/navigation";
import { requireCtx } from "@/lib/session";
import { WelcomeForm } from "./welcome-form";

export const metadata = { title: "Bienvenida" };

export default async function BienvenidaPage() {
  const ctx = await requireCtx();
  if (ctx.role !== "owner") redirect("/hoy");
  const s = ctx.workspace.settings;
  const enabled = ctx.workspace.enabledModules;
  const personalOn = PERSONAL_MODULES.some((m) => enabled.includes(m));
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        eyebrow={s.onboardedAt ? "Podés cambiarlo cuando quieras" : "Paso 1 de 1 · tarda dos minutos"}
        title={s.onboardedAt ? "Tu negocio y tus secciones" : "Te damos la bienvenida a AGENCYOS"}
        description="Contanos de tu negocio y cómo lo vas a usar. Con eso armamos el menú, los presupuestos y el portal de tus clientes con tu marca. Nada de esto borra datos."
      />
      <Card className="p-5 md:p-6">
        <WelcomeForm
          profiles={USAGE_PROFILES.map((p) => ({ key: p.key, label: p.label, description: p.description, count: p.modules.length }))}
          defaults={{
            agencyName: s.agencyName ?? ctx.workspace.name ?? "",
            agencyTagline: s.agencyTagline ?? "",
            contactName: s.contactName ?? ctx.user.name ?? "",
            agencyEmail: s.agencyEmail ?? "",
            agencyPhone: s.agencyPhone ?? "",
            agencyCity: s.agencyCity ?? "",
            agencyWebsite: s.agencyWebsite ?? "",
            profile: enabled.includes("sites") ? "agencia" : "servicios",
            personal: personalOn,
          }}
          again={Boolean(s.onboardedAt)}
        />
      </Card>
    </div>
  );
}
