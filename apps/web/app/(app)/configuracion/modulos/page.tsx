import { MODULE_GROUPS, OPTIONAL_MODULES } from "@agencyos/modules/settings/service";
import { Card } from "@agencyos/ui";
import Link from "next/link";
import { requireCtx } from "@/lib/session";
import { ModulesForm } from "./modules-form";

export const metadata = { title: "Módulos · Configuración" };

export default async function ModulesPage() {
  const ctx = await requireCtx();
  return (
    <Card className="p-5">
      <p className="mb-1 text-[14px] text-text">Prendé solo lo que usás: el menú queda más corto y más claro.</p>
      <p className="mb-5 text-[13px] text-text-muted">
        Apagar una sección la saca del menú y de los avisos, pero no borra nada: si la volvés a prender, está todo como lo dejaste. ¿No sabés por dónde empezar?
        Usá la{" "}
        <Link href="/bienvenida" className="text-accent underline-offset-2 hover:underline">
          bienvenida
        </Link>{" "}
        y elegí un perfil.
      </p>
      <ModulesForm
        groups={MODULE_GROUPS.map((g) => ({ key: g.key, label: g.label }))}
        modules={OPTIONAL_MODULES.map((m) => ({ key: m.key, label: m.label, description: m.description, group: m.group }))}
        enabled={ctx.workspace.enabledModules}
      />
    </Card>
  );
}
