"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { pushRecent } from "@/lib/recent";

const SUFFIX = / · AGENCYOS$/;

/** Anota cada pantalla que abrís (para «Seguir donde estabas» en Hoy y en la paleta). No dibuja nada. */
export function RecentTracker({ workspaceId }: { workspaceId: string }) {
  const path = usePathname();
  useEffect(() => {
    // El título lo pone Next después de navegar: esperar un momento y leerlo.
    const t = window.setTimeout(() => {
      const title = document.title.replace(SUFFIX, "").trim();
      if (!title || title === "AGENCYOS") return;
      // Las fichas suelen tener títulos genéricos («Evaluación · ¿Conviene?»): usar el h1 si hay uno.
      const h1 = document.querySelector("main h1")?.textContent?.trim();
      const section = title.split(" · ").at(-1) ?? title;
      const name = h1 && h1 !== section ? `${h1} · ${section}` : title;
      pushRecent(workspaceId, { href: `${path}${window.location.search}`, title: name });
    }, 700);
    return () => window.clearTimeout(t);
  }, [path, workspaceId]);
  return null;
}
