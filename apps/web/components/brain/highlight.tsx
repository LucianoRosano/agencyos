import { normText } from "@agencyos/modules/brain/text";

/** Resalta las palabras buscadas (sin depender de acentos ni mayúsculas; acepta variantes: envío/envíos). */
export function Highlight({ text, terms }: { text: string; terms: string[] }) {
  const stems = terms.map((t) => (t.length > 5 ? t.slice(0, t.length - 2) : t));
  if (!stems.length) return <>{text}</>;
  let at = 0;
  const parts = text.split(/(\s+)/).map((w) => {
    const key = at;
    at += w.length;
    const n = normText(w).replace(/[^a-z0-9ñ]/g, "");
    return { key, w, hit: n.length > 2 && stems.some((s) => n.startsWith(s)) };
  });
  return (
    <>
      {parts.map((p) =>
        p.hit ? (
          <mark key={p.key} className="rounded bg-accent-soft px-0.5 text-text">
            {p.w}
          </mark>
        ) : (
          <span key={p.key}>{p.w}</span>
        ),
      )}
    </>
  );
}
