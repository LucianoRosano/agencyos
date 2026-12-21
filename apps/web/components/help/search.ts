const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** ¿El texto responde a la búsqueda? Todas las palabras tienen que aparecer (sin importar tildes ni mayúsculas). */
export function helpMatches(q: string, ...texts: (string | undefined)[]) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = norm(texts.filter(Boolean).join(" "));
  return words.every((w) => hay.includes(w));
}
