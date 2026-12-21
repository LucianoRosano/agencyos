import { Card, PageHeader } from "@agencyos/ui";
import { FAQ, GLOSSARY, GUIDES, SECTION_HELP } from "@/components/help/help-content";
import { helpTopicFor } from "@/components/help/topic";
import { APP_MAP } from "@/components/shell/app-map";
import { navFor } from "@/components/shell/nav-config";
import { requireCtx } from "@/lib/session";
import { HelpBrowser } from "./help-browser";

export const metadata = { title: "Ayuda" };

export default async function AyudaPage({ searchParams }: { searchParams: Promise<{ desde?: string }> }) {
  const ctx = await requireCtx();
  const { desde } = await searchParams;
  const enabled = ctx.role === "member" ? ctx.workspace.enabledModules.filter((m) => m === "projects" || m === "sites") : ctx.workspace.enabledModules;
  const owner = ctx.role === "owner" || ctx.role === "admin";
  const on = (m?: string) => !m || enabled.includes(m);
  const from = desde?.startsWith("/") && !desde.startsWith("/ayuda") ? helpTopicFor(desde, enabled, ctx.role) : null;
  const sections = navFor(enabled, ctx.role).map((n) => ({
    key: n.key,
    label: n.label,
    href: n.href,
    what: APP_MAP[n.key]?.what ?? "",
    start: SECTION_HELP[n.key]?.start ?? [],
    tip: SECTION_HELP[n.key]?.tip,
  }));
  const firstStepsHidden = ctx.role === "owner" && Boolean(ctx.workspace.settings.firstStepsHiddenAt);
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        eyebrow="Ayuda"
        title="¿En qué te ayudamos?"
        description="Guías paso a paso, qué es cada palabra y las preguntas que más se hacen. En cualquier pantalla, el botón «?» de arriba te explica esa pantalla."
      />
      {from ? (
        <Card className="mb-6 p-5">
          <p className="mb-1 text-[13px] text-text-muted">La pantalla que estabas viendo</p>
          <h2 className="text-[17px] font-medium text-text">{from.title}</h2>
          {from.what ? <p className="mt-1 text-[14px] text-text-muted">{from.what}</p> : null}
          {from.start.length ? (
            <ol className="mt-3 flex list-decimal flex-col gap-1.5 pl-5 text-[14px] text-text">
              {from.start.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          ) : null}
          {from.tip ? <p className="mt-3 text-[13px] text-text-muted">💡 {from.tip}</p> : null}
        </Card>
      ) : null}
      <HelpBrowser
        guides={GUIDES.filter((g) => on(g.module) && (!g.ownerOnly || owner)).map((g) => ({ key: g.key, title: g.title, steps: g.steps }))}
        sections={sections}
        glossary={GLOSSARY.filter((g) => on(g.module)).map((g) => ({ term: g.term, plain: g.plain }))}
        faq={FAQ}
        firstStepsHidden={firstStepsHidden}
      />
    </div>
  );
}
