import { APP_MAP } from "@/components/shell/app-map";
import { navFor } from "@/components/shell/nav-config";
import { navKeyForPath, pageHelpForPath, SECTION_HELP } from "./help-content";

export type HelpTopic = { title: string; what: string; start: string[]; inside: string[]; tip?: string; module?: string };

/** Qué explicar en una ruta: una pantalla suelta (Configuración, Papelera…) o la sección del menú de prefijo más largo. */
export function helpTopicFor(path: string, enabled: string[], role: string): HelpTopic | null {
  const page = pageHelpForPath(path);
  if (page) return { title: page.title, what: page.what, start: page.start, inside: [] };
  const nav = navKeyForPath(path, navFor(enabled, role));
  if (!nav) return null;
  const map = APP_MAP[nav.key];
  const sec = SECTION_HELP[nav.key];
  return { title: nav.label, what: map?.what ?? "", start: sec?.start ?? [], inside: map?.inside ?? [], tip: sec?.tip, module: nav.module };
}
