import { RADAR_RING_LABEL, RADAR_RINGS, type RadarRing } from "@agencyos/core/evolution";
import { radarItems } from "@agencyos/modules/evolution/queries";
import { Badge, BlockCard, EmptyState } from "@agencyos/ui";
import { Radar } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { RadarForm, RadarRowActions } from "@/components/central/evolution";
import { CentralHeader, centralCtx } from "@/components/central/server";

export const metadata = { title: "Radar tecnológico" };

const RING_TONE: Record<RadarRing, "success" | "info" | "neutral" | "warning" | "danger"> = {
  adopt: "success",
  trial: "info",
  assess: "neutral",
  hold: "warning",
  reject: "danger",
};
const RING_HINT: Record<RadarRing, string> = {
  adopt: "Conviene usarla.",
  trial: "Vale la pena probarla.",
  assess: "Falta investigar.",
  hold: "No conviene todavía.",
  reject: "No aporta lo suficiente o tiene riesgos.",
};

export default async function RadarPage({ searchParams }: { searchParams: Promise<{ origen?: string }> }) {
  const ctx = await centralCtx();
  if (ctx.role !== "owner" && ctx.role !== "admin") redirect("/central");
  const { origen } = await searchParams;
  const all = await radarItems(ctx);
  const items = origen === "en_uso" || origen === "evaluando" ? all.filter((i) => i.origin === origen) : all;
  const rings = RADAR_RINGS.map((r) => ({ value: r, label: `${RADAR_RING_LABEL[r]} — ${RING_HINT[r]}` }));
  const tab = (key: string | undefined, label: string) => (
    <Link
      href={key ? `/central/evolucion/radar?origen=${key}` : "/central/evolucion/radar"}
      className={`inline-flex min-h-11 items-center rounded-md px-3 text-[13px] ${origen === key ? "bg-surface-2 font-medium" : "text-text-muted hover:text-text"}`}
    >
      {label}
    </Link>
  );

  return (
    <div className="mx-auto max-w-6xl">
      <CentralHeader
        active="evolucion"
        title="Radar tecnológico"
        description="Lo que el proyecto usa (con versión, licencia y avisos reales) y lo que se evalúa. La recomendación la pone una persona."
        actions={<RadarForm rings={rings} />}
      />
      <div className="mb-4 flex flex-wrap gap-1">
        <Link href="/central/evolucion" className="inline-flex min-h-11 items-center pr-3 text-[13px] text-text-muted hover:text-text">
          ← Evolución
        </Link>
        {tab(undefined, `Todo (${all.length})`)}
        {tab("en_uso", "En uso")}
        {tab("evaluando", "En evaluación")}
      </div>
      {items.length ? (
        <div className="flex flex-col gap-5">
          {RADAR_RINGS.map((ring) => {
            const list = items.filter((i) => i.ring === ring);
            if (!list.length) return null;
            return (
              <BlockCard key={ring} icon={<Radar />} title={`${RADAR_RING_LABEL[ring]} (${list.length})`}>
                <ul className="flex flex-col divide-y divide-border">
                  {list.map((i) => (
                    <li key={i.id} className="flex items-start justify-between gap-3 py-2">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2 text-[14px] font-medium">
                          {i.url ? (
                            <a href={i.url} target="_blank" rel="noreferrer noopener" className="break-all hover:underline">
                              {i.name}
                            </a>
                          ) : (
                            <span className="break-all">{i.name}</span>
                          )}
                          <Badge tone={RING_TONE[i.ring as RadarRing]}>{RADAR_RING_LABEL[i.ring as RadarRing]}</Badge>
                          <Badge>{i.origin === "en_uso" ? "En uso" : "Evaluando"}</Badge>
                        </p>
                        <p className="break-words text-[12px] text-text-muted">
                          {i.category}
                          {i.version ? ` · ${i.version}` : ""}
                          {i.latestVersion && i.latestVersion !== i.version ? ` → ${i.latestVersion}` : ""}
                          {i.license ? ` · ${i.license}` : ""}
                          {i.maintenance ? ` · ${i.maintenance}` : ""}
                        </p>
                        {i.recommendation ? <p className="mt-1 break-words text-[13px]">{i.recommendation}</p> : null}
                      </div>
                      <RadarRowActions
                        rings={rings}
                        item={{
                          id: i.id,
                          name: i.name,
                          category: i.category,
                          ring: i.ring,
                          description: i.description,
                          url: i.url,
                          docsUrl: i.docsUrl,
                          repoUrl: i.repoUrl,
                          license: i.license,
                          price: i.price,
                          maintenance: i.maintenance,
                          compatibility: i.compatibility,
                          benefits: i.benefits,
                          limitations: i.limitations,
                          risks: i.risks,
                          alternatives: i.alternatives,
                          recommendation: i.recommendation,
                        }}
                      />
                    </li>
                  ))}
                </ul>
              </BlockCard>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon={<Radar />}
          title="El radar está vacío"
          description="«Revisar dependencias» en Evolución carga lo que el proyecto ya usa. También podés agregar una tecnología para evaluar."
          action={<RadarForm rings={rings} />}
        />
      )}
    </div>
  );
}
