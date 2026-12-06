import { listMissions } from "@agencyos/modules/agency/missions";
import { agencyAgent } from "@agencyos/modules/agency/registry";
import { BlockCard, Card, EmptyState } from "@agencyos/ui";
import { ListChecks, Sparkles } from "lucide-react";
import Link from "next/link";
import { AskCentral } from "@/components/central/forms";
import { CentralHeader, centralCtx, dateTime, MissionStatus } from "@/components/central/server";

export const metadata = { title: "Misiones" };

export default async function MisionesPage() {
  const ctx = await centralCtx();
  const missions = await listMissions(ctx, { limit: 100 });
  return (
    <div className="mx-auto max-w-5xl">
      <CentralHeader
        active="misiones"
        title="Misiones"
        description="Cada pedido a la Central es una misión: quién intervino, qué encontró cada uno y dónde no coinciden."
      />
      <div className="flex flex-col gap-5">
        <BlockCard icon={<Sparkles />} title="Nueva misión">
          <AskCentral />
        </BlockCard>
        {missions.length ? (
          <Card className="p-2 md:p-3">
            <ul className="flex flex-col divide-y divide-border">
              {missions.map((m) => (
                <li key={m.id}>
                  <Link
                    href={`/central/misiones/${m.id}`}
                    className="flex min-h-14 flex-col gap-1 rounded-md px-2 py-2.5 hover:bg-surface-2 md:flex-row md:items-center md:justify-between md:gap-3"
                  >
                    <span className="min-w-0">
                      <span className="block font-medium">{m.title}</span>
                      <span className="block truncate text-[12px] text-text-muted">
                        {dateTime(m.createdAt)} · {(m.agents ?? []).map((k) => agencyAgent(k)?.name ?? k).join(", ")}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {m.conflicts ? (
                        <span className="text-[12px] text-warning">
                          {m.conflicts} contradicción{m.conflicts === 1 ? "" : "es"}
                        </span>
                      ) : null}
                      <MissionStatus status={m.status} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ) : (
          <Card>
            <EmptyState
              icon={<ListChecks />}
              title="Sin misiones"
              description="Escribí arriba lo que necesitás. Ej.: «Revisá mis finanzas y decime qué priorizar esta semana»."
            />
          </Card>
        )}
      </div>
    </div>
  );
}
