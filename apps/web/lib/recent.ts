/**
 * «Seguir donde estabas»: las últimas pantallas que abriste, en este dispositivo (localStorage, por espacio de trabajo).
 * No guarda datos del negocio, solo el título y la dirección de la pantalla.
 */
export type RecentItem = { href: string; title: string; at: number };

const MAX = 15;
const key = (workspaceId: string) => `ag:recent:${workspaceId}`;
export const RECENT_EVENT = "ag:recent-changed";

/** Pantallas que no suman como «dónde quedaste» (se llega siempre desde el menú). */
const SKIP = [/^\/hoy\/?$/, /^\/foco/, /^\/configuracion/, /\/(nuevo|nueva)\/?$/, /^\/notificaciones/];

export function readRecent(workspaceId: string): RecentItem[] {
  if (typeof window === "undefined" || !workspaceId) return [];
  try {
    const raw = JSON.parse(window.localStorage.getItem(key(workspaceId)) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((x): x is RecentItem => !!x && typeof x.href === "string" && x.href.startsWith("/") && typeof x.title === "string" && typeof x.at === "number")
      .slice(0, MAX);
  } catch {
    return [];
  }
}

export function pushRecent(workspaceId: string, item: { href: string; title: string }) {
  if (typeof window === "undefined" || !workspaceId) return;
  const path = item.href.split("?")[0] ?? item.href;
  if (SKIP.some((r) => r.test(path)) || !item.title.trim()) return;
  const list = readRecent(workspaceId).filter((x) => (x.href.split("?")[0] ?? x.href) !== path);
  list.unshift({ href: item.href, title: item.title.slice(0, 120), at: Date.now() });
  try {
    window.localStorage.setItem(key(workspaceId), JSON.stringify(list.slice(0, MAX)));
    window.dispatchEvent(new Event(RECENT_EVENT));
  } catch {
    // Sin espacio o modo privado: no pasa nada, es solo una ayuda.
  }
}

/** Quita una pantalla que ya no existe (por ejemplo, algo que mandaste a la papelera). */
export function dropRecent(workspaceId: string, href: string) {
  if (typeof window === "undefined" || !workspaceId) return;
  try {
    window.localStorage.setItem(key(workspaceId), JSON.stringify(readRecent(workspaceId).filter((x) => x.href !== href)));
    window.dispatchEvent(new Event(RECENT_EVENT));
  } catch {}
}

/** «hace 5 min», «hace 2 h», «ayer», «el 03/12». */
export function agoText(at: number, now = Date.now()) {
  const m = Math.floor((now - at) / 60_000);
  if (m < 1) return "recién";
  if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `hace ${h} h`;
  if (h < 48) return "ayer";
  const d = new Date(at);
  return `el ${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}
