"use client";

import { Card, EmptyState, Input, SectionLabel } from "@agencyos/ui";
import { Search } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { showFirstStepsAction } from "@/app/(app)/bienvenida/actions";
import { helpMatches } from "@/components/help/search";
import { useAction } from "@/components/use-action";

type Step = { text: string; href?: string };
type Props = {
  guides: { key: string; title: string; steps: Step[] }[];
  sections: { key: string; label: string; href: string; what: string; start: string[]; tip?: string }[];
  glossary: { term: string; plain: string }[];
  faq: { q: string; a: string }[];
  firstStepsHidden: boolean;
};

export function HelpBrowser({ guides, sections, glossary, faq, firstStepsHidden }: Props) {
  const [q, setQ] = useState("");
  const query = useDeferredValue(q);
  const { exec, pending } = useAction();
  const g = guides.filter((x) => helpMatches(query, x.title, ...x.steps.map((s) => s.text)));
  const s = sections.filter((x) => helpMatches(query, x.label, x.what, x.tip, ...x.start));
  const t = glossary.filter((x) => helpMatches(query, x.term, x.plain));
  const f = faq.filter((x) => helpMatches(query, x.q, x.a));
  const nothing = !g.length && !s.length && !t.length && !f.length;
  return (
    <div className="flex flex-col gap-8">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-faint" aria-hidden />
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscá una palabra: cobro, portal, copia, presupuesto…"
          aria-label="Buscar en la ayuda"
          className="pl-9 text-base md:text-sm"
        />
      </div>

      {firstStepsHidden && !query ? (
        <Card className="flex flex-col items-start gap-2 p-4 md:flex-row md:items-center md:justify-between">
          <p className="text-[14px] text-text">Ocultaste «Primeros pasos» en Hoy.</p>
          <button
            type="button"
            disabled={pending}
            onClick={() => exec(() => showFirstStepsAction(), { success: "Primeros pasos otra vez en Hoy", redirectTo: "/hoy" })}
            className="inline-flex min-h-11 items-center text-[14px] text-accent underline-offset-2 hover:underline"
          >
            Volver a mostrarlos
          </button>
        </Card>
      ) : null}

      {nothing ? (
        <EmptyState
          icon={<Search />}
          title="No encontramos eso en la ayuda"
          description="Probá con otra palabra, o buscalo en toda la app con Ctrl/⌘ K."
          action={
            <button type="button" onClick={() => setQ("")} className="inline-flex min-h-11 items-center text-[14px] text-accent">
              Ver toda la ayuda
            </button>
          }
        />
      ) : null}

      {g.length ? (
        <section aria-labelledby="h-guias">
          <SectionLabel className="mb-3">
            <span id="h-guias">Paso a paso</span>
          </SectionLabel>
          <div className="grid gap-3 md:grid-cols-2">
            {g.map((x) => (
              <Card key={x.key} id={`guia-${x.key}`} className="scroll-mt-24 p-4">
                <h3 className="mb-2 text-[15px] font-medium text-text">{x.title}</h3>
                <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-[14px] text-text-muted">
                  {x.steps.map((st) => (
                    <li key={st.text}>
                      {st.href ? (
                        <Link href={st.href} className="text-text underline underline-offset-2 hover:text-accent">
                          {st.text}
                        </Link>
                      ) : (
                        st.text
                      )}
                    </li>
                  ))}
                </ol>
              </Card>
            ))}
          </div>
        </section>
      ) : null}

      {s.length ? (
        <section aria-labelledby="h-secciones">
          <SectionLabel className="mb-3">
            <span id="h-secciones">Cada sección</span>
          </SectionLabel>
          <Card className="divide-y divide-border">
            {s.map((x) => (
              <details key={x.key} className="group p-4" open={Boolean(query)}>
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3">
                  <span>
                    <span className="block text-[15px] font-medium text-text">{x.label}</span>
                    <span className="block text-[13px] text-text-muted">{x.what}</span>
                  </span>
                  <span aria-hidden className="text-text-faint transition-transform group-open:rotate-90">
                    ›
                  </span>
                </summary>
                {x.start.length ? (
                  <ol className="mt-3 flex list-decimal flex-col gap-1.5 pl-5 text-[14px] text-text">
                    {x.start.map((st) => (
                      <li key={st}>{st}</li>
                    ))}
                  </ol>
                ) : null}
                {x.tip ? <p className="mt-2 text-[13px] text-text-muted">💡 {x.tip}</p> : null}
                <Link href={x.href} className="mt-2 inline-flex min-h-11 items-center text-[14px] text-accent underline-offset-2 hover:underline">
                  Ir a {x.label}
                </Link>
              </details>
            ))}
          </Card>
        </section>
      ) : null}

      {t.length ? (
        <section aria-labelledby="h-glosario">
          <SectionLabel className="mb-3">
            <span id="h-glosario">Glosario: qué quiere decir cada cosa</span>
          </SectionLabel>
          <Card className="p-4">
            <dl className="grid gap-x-6 gap-y-3 md:grid-cols-2">
              {t.map((x) => (
                <div key={x.term}>
                  <dt className="text-[14px] font-medium text-text">{x.term}</dt>
                  <dd className="text-[13px] text-text-muted">{x.plain}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </section>
      ) : null}

      {f.length ? (
        <section aria-labelledby="h-faq">
          <SectionLabel className="mb-3">
            <span id="h-faq">Preguntas frecuentes</span>
          </SectionLabel>
          <Card className="divide-y divide-border">
            {f.map((x) => (
              <details key={x.q} className="p-4" open={Boolean(query)}>
                <summary className="flex min-h-11 cursor-pointer list-none items-center text-[15px] font-medium text-text">{x.q}</summary>
                <p className="mt-1 text-[14px] text-text-muted">{x.a}</p>
              </details>
            ))}
          </Card>
        </section>
      ) : null}

      <p className="pb-4 text-[13px] text-text-muted">
        Atajos de teclado: apretá <kbd className="rounded border border-border px-1.5 font-mono text-[11px]">?</kbd> en cualquier pantalla.
      </p>
    </div>
  );
}
