const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Terminaciones comunes en castellano (plural, verbo, género): «cobro», «cobrar» y «cobros» comparten la raíz «cobr».
const ENDINGS = /(?:aciones|iciones|ciones|cion|mente|ando|iendo|ados|adas|idos|idas|ado|ada|ido|ida|ar|er|ir|es|os|as|o|a|e|s)$/;

/** Formas de una palabra que valen como coincidencia: la palabra, sin la «s» final y su raíz (de 4 letras o más). */
function forms(w: string): string[] {
  const out = [w];
  if (w.length >= 4 && w.endsWith("s")) out.push(w.slice(0, -1));
  if (w.length >= 5) {
    const root = w.replace(ENDINGS, "");
    if (root.length >= 4 && root !== w) out.push(root);
  }
  return out;
}

/**
 * ¿El texto responde a la búsqueda? Todas las palabras tienen que aparecer, sin importar tildes ni mayúsculas
 * y aceptando otra forma de la misma palabra («cobro» encuentra «Por cobrar»; «pagos», «Registrar un pago»).
 */
export function helpMatches(q: string, ...texts: (string | undefined)[]) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = norm(texts.filter(Boolean).join(" "));
  return words.every((w) => forms(w).some((f) => hay.includes(f)));
}
