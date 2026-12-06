import { type IntegrationStatus, integrationStates } from "@agencyos/modules/agency/integrations";
import { Badge, Card } from "@agencyos/ui";
import Link from "next/link";
import { CentralHeader, centralCtx, dateTime } from "@/components/central/server";

export const metadata = { title: "Integraciones" };

const CATEGORY: Record<string, string> = {
  ia: "Inteligencia artificial",
  datos: "Datos de mercado",
  negocio: "Negocios",
  comunicacion: "Comunicación",
  infraestructura: "Infraestructura",
  investigacion: "Investigación y noticias",
};
const STATUS: Record<IntegrationStatus, { tone: "success" | "info" | "warning" | "neutral"; text: string }> = {
  configurada: { tone: "success", text: "Configurada" },
  publica: { tone: "info", text: "Pública (sin clave)" },
  pendiente: { tone: "warning", text: "Pendiente de configuración" },
  sin_api: { tone: "neutral", text: "Sin API pública" },
};

export default async function IntegracionesPage() {
  const ctx = await centralCtx();
  const list = await integrationStates(ctx);
  const cats = Object.keys(CATEGORY).filter((c) => list.some((i) => i.category === c));
  return (
    <div className="mx-auto max-w-5xl">
      <CentralHeader
        active="integraciones"
        title="Integraciones"
        description="Qué servicios usa la agencia, cuáles andan y cuáles faltan. Nada se simula: lo que no está conectado queda pendiente y los agentes que lo necesitan te lo avisan."
      />
      <div className="flex flex-col gap-6">
        {cats.map((c) => (
          <section key={c} aria-labelledby={`cat-${c}`} className="flex flex-col gap-3">
            <h2 id={`cat-${c}`} className="text-[17px] font-semibold">
              {CATEGORY[c]}
            </h2>
            <div className="grid gap-3 md:grid-cols-2 [&>*]:min-w-0">
              {list
                .filter((i) => i.category === c)
                .map((i) => (
                  <Card key={i.key} className={`flex flex-col gap-2 p-4 ${i.lastError ? "border-danger/40" : ""}`}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <span className="font-semibold">{i.name}</span>
                      <Badge tone={STATUS[i.status].tone}>{STATUS[i.status].text}</Badge>
                    </div>
                    <p className="text-[13px] text-text-muted">{i.enables}</p>
                    {i.detail ? <p className="text-[13px]">{i.detail}</p> : null}
                    {i.status === "pendiente" && i.howTo ? <p className="text-[13px] text-text-muted">Cómo: {i.howTo}</p> : null}
                    {i.lastError ? <p className="text-[13px] text-danger">Último error: {i.lastError.slice(0, 200)}</p> : null}
                    <p className="mt-auto flex flex-wrap gap-x-3 pt-1 text-[12px] text-text-faint">
                      <span>Costo: {i.cost}</span>
                      {i.lastOkAt ? <span>Último uso bien: {dateTime(i.lastOkAt)}</span> : null}
                      {i.href ? (
                        <Link href={i.href} className="text-accent underline underline-offset-2">
                          Abrir
                        </Link>
                      ) : null}
                    </p>
                  </Card>
                ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
