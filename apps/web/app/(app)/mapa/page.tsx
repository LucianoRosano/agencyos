import { Card, PageHeader, SectionLabel } from "@agencyos/ui";
import Link from "next/link";
import { APP_MAP, EXTRA_PAGES } from "@/components/shell/app-map";
import { NAV_GROUP_LABEL, type NavGroup, navFor } from "@/components/shell/nav-config";
import { requireCtx } from "@/lib/session";

export const metadata = { title: "Mapa" };

const GROUPS: (NavGroup | "inicio")[] = ["inicio", "agencia", "personal", "conocimiento", "sistema"];

export default async function MapaPage() {
  const ctx = await requireCtx();
  const limited = ctx.role === "member";
  const enabled = limited ? ctx.workspace.enabledModules.filter((m) => m === "projects" || m === "sites") : ctx.workspace.enabledModules;
  const items = navFor(enabled, ctx.role);
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Para no perderse"
        title="Mapa de AGENCYOS"
        description="Dónde está cada cosa y para qué sirve. Atajo: G y la letra de cada sección (por ejemplo G T = Tareas). Ctrl/⌘ K busca todo, también por lo que hay adentro («gastos», «parcial», «firma»)."
      />
      {GROUPS.map((g) => {
        const list = items.filter((n) => (n.group ?? "inicio") === g);
        if (!list.length) return null;
        return (
          <section key={g} className="mb-6">
            <SectionLabel className="mb-2">{g === "inicio" ? "Inicio" : NAV_GROUP_LABEL[g]}</SectionLabel>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {list.map((n) => {
                const m = APP_MAP[n.key];
                return (
                  <Link
                    key={n.key}
                    href={n.href}
                    className="flex flex-col gap-1.5 rounded-[var(--radius-card)] border border-border bg-surface p-4 hover:border-border-strong focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <span className="flex items-center gap-2 font-medium text-text [&_svg]:size-4 [&_svg]:text-text-muted">
                      {n.icon}
                      {n.label}
                      {n.go ? (
                        <kbd className="ml-auto hidden rounded border border-border px-1.5 font-mono text-[11px] text-text-muted md:inline">G {n.go}</kbd>
                      ) : null}
                    </span>
                    {m ? <span className="text-[13px] text-text-muted">{m.what}</span> : null}
                    {m?.inside.length ? <span className="text-[12px] text-text-muted">Adentro: {m.inside.join(" · ")}</span> : null}
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })}
      <section className="mb-6">
        <SectionLabel className="mb-2">Además</SectionLabel>
        <Card className="divide-y divide-border">
          {EXTRA_PAGES.filter(
            (p) =>
              p.href !== "/mapa" && (!limited || ["/notificaciones", "/configuracion", "/configuracion/notificaciones", "/foco", "/ayuda"].includes(p.href)),
          ).map((p) => (
            <Link
              key={p.href}
              href={p.href}
              className="flex min-h-11 flex-col justify-center gap-0.5 px-4 py-2.5 hover:bg-surface-2 md:flex-row md:items-center md:justify-start md:gap-3"
            >
              <span className="font-medium text-text md:w-56 md:shrink-0">{p.label}</span>
              <span className="text-[13px] text-text-muted">{p.what}</span>
            </Link>
          ))}
        </Card>
      </section>
    </div>
  );
}
