import { can, formatDateTime } from "@agencyos/core";
import { listBackups } from "@agencyos/modules/backups/service";
import { listAccounts } from "@agencyos/modules/finance/queries";
import { CLIENT_TEMPLATE, TX_TEMPLATE } from "@agencyos/modules/import/service";
import { Card, SectionLabel } from "@agencyos/ui";
import { formatBytes } from "@/components/library/file-visual";
import { requireCtx } from "@/lib/session";
import { BackupsPanel } from "./backups-ui";
import { ExportButton } from "./export-button";
import { ImportPanel } from "./import-ui";

export const metadata = { title: "Datos · Configuración" };

export default async function DataPage() {
  const ctx = await requireCtx();
  const canFinance = can(ctx, "create", "finance");
  const accounts = canFinance ? await listAccounts(ctx) : [];
  // Las copias guardan todo (también inversiones y Vida): solo las ve el dueño.
  const canBackups = can(ctx, "read", "export") && can(ctx, "read", "investment") && can(ctx, "read", "life");
  const copies = canBackups ? await listBackups(ctx) : [];
  return (
    <div className="flex flex-col gap-5">
      <Card className="p-5">
        <SectionLabel className="mb-2">Importar desde CSV</SectionLabel>
        <p className="mb-4 text-[14px] text-text-muted">
          Traé tus clientes o los movimientos de un banco o de una planilla. Primero ves qué se va a crear y qué se saltea; nada se pisa.
        </p>
        <ImportPanel
          canFinance={canFinance}
          accounts={accounts.map((a) => ({ value: a.id, label: `${a.name} · ${a.currency}` }))}
          templates={{ clientes: CLIENT_TEMPLATE, movimientos: TX_TEMPLATE }}
        />
      </Card>
      {canBackups ? (
        <Card className="p-5">
          <SectionLabel className="mb-2">Copias de seguridad</SectionLabel>
          <p className="mb-4 text-[14px] text-text-muted">
            Todas las noches (3:10) se guarda una copia de todos tus datos —agencia, comercios, Vida, inversiones y estrategias—{" "}
            <strong className="font-medium text-text">cifrada</strong>, y se verifica que abra completa. Quedan las últimas 7 diarias, 4 semanales y 12
            mensuales, y las 5 últimas que pidas a mano. Si una falla, te avisa. Esto se suma al backup del servidor (base y archivos, a tu Google Drive).
          </p>
          <BackupsPanel
            copies={copies.map((c) => ({
              id: c.id,
              kind: c.kind,
              status: c.status,
              size: formatBytes(c.bytes),
              when: formatDateTime(c.createdAt),
              detail: `${(c.rows ?? 0).toLocaleString("es-AR")} filas en ${c.tables ?? 0} tablas`,
              error: c.error,
            }))}
          />
        </Card>
      ) : null}
      <Card className="p-5">
        <SectionLabel className="mb-2">Exportación total</SectionLabel>
        <p className="mb-4 text-[14px] text-text-muted">
          Un ZIP con todos tus datos en JSON (una tabla por archivo, también inversiones, estrategias y comercios) y tus notas en Markdown compatibles con
          Obsidian. No incluye contraseñas ni tokens. Queda registrado en la auditoría.
        </p>
        <ExportButton />
      </Card>
    </div>
  );
}
