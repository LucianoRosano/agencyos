"use client";

import { SectionLabel, Sheet } from "@agencyos/ui";
import Link from "next/link";
import { GUIDES } from "./help-content";
import { helpTopicFor } from "./topic";

/** Hoja «?»: explica la pantalla actual. Se descarga recién al tocar el botón (no suma al JS inicial). */
export function HelpSheet({ path, enabled, role, onClose }: { path: string; enabled: string[]; role: string; onClose: () => void }) {
  const t = helpTopicFor(path, enabled, role);
  const guides = t?.module ? GUIDES.filter((g) => g.module === t.module) : [];
  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={t ? `Ayuda: ${t.title}` : "Ayuda"}
      description={t?.what || "Guías, glosario y preguntas frecuentes."}
    >
      <div className="flex flex-col gap-5 text-[14px]">
        {t?.start.length ? (
          <section>
            <SectionLabel className="mb-2">Cómo se usa</SectionLabel>
            <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-text">
              {t.start.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </section>
        ) : null}
        {t?.tip ? <p className="rounded-[10px] bg-surface-2 p-3 text-[13px] text-text-muted">💡 {t.tip}</p> : null}
        {t?.inside.length ? (
          <section>
            <SectionLabel className="mb-2">Qué hay adentro</SectionLabel>
            <p className="text-[13px] text-text-muted">{t.inside.join(" · ")}</p>
          </section>
        ) : null}
        {guides.length ? (
          <section>
            <SectionLabel className="mb-2">Paso a paso</SectionLabel>
            <ul className="flex flex-col gap-1">
              {guides.map((g) => (
                <li key={g.key}>
                  <Link
                    href={`/ayuda#guia-${g.key}`}
                    onClick={onClose}
                    className="inline-flex min-h-11 items-center text-accent underline-offset-2 hover:underline"
                  >
                    {g.title}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <div className="flex flex-wrap gap-x-5 gap-y-1 border-t border-border pt-3">
          <Link
            href={`/ayuda?desde=${encodeURIComponent(path)}`}
            onClick={onClose}
            className="inline-flex min-h-11 items-center text-accent underline-offset-2 hover:underline"
          >
            Toda la ayuda y el glosario
          </Link>
          <Link href="/mapa" onClick={onClose} className="inline-flex min-h-11 items-center text-text-muted underline-offset-2 hover:text-text hover:underline">
            Mapa de secciones
          </Link>
        </div>
      </div>
    </Sheet>
  );
}
