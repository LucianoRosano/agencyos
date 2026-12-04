/**
 * Motor genérico de informes para imprimir: cualquier módulo arma un `ReportDoc` (datos clave + secciones con
 * tablas, barras, listas, texto) y sale un PDF A4 con la papelería común (membrete, secciones numeradas, pie con
 * página y fecha). Pensado para papel en blanco y negro: los estados van escritos, nunca solo con color.
 * Plantilla pura (sin Node ni navegador) salvo `renderReportPdf`.
 */
import { formatDate, type ReportBlock, type ReportColumn, type ReportDoc, type ReportFact } from "@agencyos/core";

export type { ReportBlock, ReportColumn, ReportDoc, ReportFact, ReportSection } from "@agencyos/core";

import { docFontCss } from "./fonts";
import { esc, letterhead, PAPER_CSS, pageChrome, sectionCounter } from "./paper";
import { mdToHtml } from "./quote-html";
import { htmlToPdf } from "./render";

const CSS = `
.hero { margin:36px 0 0; }
.hero .rule { height:2pt; width:46px; background:var(--accent); margin:0 0 14px; }
.sub { font-family:var(--serif); font-size:11pt; color:var(--muted); margin:14px 0 6px; font-weight:600; }
.bars { display:flex; flex-direction:column; gap:8px; }
.bars .row { break-inside:avoid; }
.bars .top { display:flex; justify-content:space-between; gap:10px; font-size:9pt; }
.bars .bar { margin-top:3px; }
.bars .bar > i { background:var(--accent); }
.empty { color:var(--faint); font-size:9pt; }
.items { list-style:none; padding:0; margin:0; }
.items li { padding:8px 0; border-bottom:0.5pt solid var(--rule); break-inside:avoid; margin:0; }
.items .tt { font-weight:600; display:flex; justify-content:space-between; gap:12px; }
.items .mk { font-size:7pt; letter-spacing:0.1em; text-transform:uppercase; border:0.6pt solid var(--ink); border-radius:3px; padding:0 5px; white-space:nowrap; font-weight:600; }
.items .mt { font-size:8.5pt; color:var(--muted); }
.items .bd { font-size:9pt; margin-top:3px; }
.items .bd p:last-child { margin-bottom:0; }
.check { list-style:none; padding:0; margin:0; }
.check li { display:flex; gap:10px; padding:6px 0; border-bottom:0.5pt solid var(--rule); break-inside:avoid; margin:0; font-size:9.5pt; }
.check .bx { flex:none; width:10pt; height:10pt; border:0.8pt solid var(--ink); border-radius:2px; margin-top:2pt; display:grid; place-items:center; font-size:8pt; line-height:1; }
.check .mt { color:var(--muted); font-size:8.5pt; margin-left:auto; white-space:nowrap; padding-left:10px; }
.check .done span:first-of-type + span { text-decoration:line-through; color:var(--muted); }
.md { font-size:9.5pt; }
.md h1, .md h2, .md h3 { font-family:var(--sans); font-size:10pt; margin:10px 0 4px; display:block; }
.md h2::after { display:none; }
.md table { border-collapse:collapse; width:100%; font-size:9pt; }
.md td, .md th { border-bottom:0.5pt solid var(--rule); padding:4px 6px; text-align:left; }
.md blockquote { margin:6px 0; padding-left:10px; border-left:2pt solid var(--rule); color:var(--muted); }
.md code { font-size:8.5pt; background:var(--soft); padding:0 3px; border-radius:2px; }
.writelines .ln { border-bottom:0.5pt solid var(--rule); height:22px; }
.pb { break-before:page; }
`;

function facts(items: ReportFact[]) {
  if (!items.length) return "";
  const cols = Math.min(items.length, 4);
  return `<div class="facts" style="--cols:${cols}">${items
    .map((f) => `<div${f.hl ? ' class="hl"' : ""}><div class="k">${esc(f.k)}</div><div class="v${f.big === false ? "" : " big"} num">${esc(f.v)}</div></div>`)
    .join("")}</div>`;
}

function block(b: ReportBlock): string {
  switch (b.type) {
    case "facts":
      return facts(b.items);
    case "subtitle":
      return `<p class="sub">${esc(b.text)}</p>`;
    case "note":
      return `<p class="note" style="margin-top:10px">${esc(b.text)}</p>`;
    case "text": {
      const html = mdToHtml(b.md);
      return html ? `<div class="md">${html}</div>` : "";
    }
    case "lines":
      return `<div class="writelines">${b.label ? `<p class="label" style="margin-top:12px">${esc(b.label)}</p>` : ""}${'<div class="ln"></div>'.repeat(Math.max(1, Math.min(b.count, 30)))}</div>`;
    case "table": {
      if (!b.rows.length) return `<p class="empty">${esc(b.empty ?? "Sin datos en el período.")}</p>`;
      const cls = (c: ReportColumn | undefined) => (c?.align === "r" ? ' class="r num"' : "");
      const hl = new Set(b.highlight ?? []);
      const head = `<thead><tr>${b.columns.map((c) => `<th${c.align === "r" ? ' class="r"' : ""}${c.width ? ` style="width:${esc(c.width)}"` : ""}>${esc(c.label)}</th>`).join("")}</tr></thead>`;
      const body = b.rows
        .map((r, i) => `<tr${hl.has(i) ? ' class="cur"' : ""}>${r.map((v, j) => `<td${cls(b.columns[j])}>${esc(v)}</td>`).join("")}</tr>`)
        .join("");
      const total = b.total ? `<tr class="total">${b.total.map((v, j) => `<td${cls(b.columns[j])}>${esc(v)}</td>`).join("")}</tr>` : "";
      return `<table class="t">${head}<tbody>${body}${total}</tbody></table>${b.note ? `<p class="muted small" style="margin-top:6px">${esc(b.note)}</p>` : ""}`;
    }
    case "bars": {
      if (!b.rows.length) return `<p class="empty">${esc(b.empty ?? "Sin datos en el período.")}</p>`;
      const max = b.max ?? Math.max(...b.rows.map((r) => Math.abs(r.value)), 1);
      return `<div class="bars">${b.rows
        .map(
          (r) =>
            `<div class="row"><div class="top"><span>${esc(r.label)}</span><span class="num">${esc(r.display)}</span></div><div class="bar"><i style="width:${Math.max(1, Math.min(100, Math.round((Math.abs(r.value) / (max || 1)) * 100)))}%"></i></div></div>`,
        )
        .join("")}</div>`;
    }
    case "list": {
      if (!b.items.length) return `<p class="empty">${esc(b.empty ?? "Nada para mostrar.")}</p>`;
      return `<ul class="items">${b.items
        .map((it) => {
          const body = it.body ? mdToHtml(it.body) : "";
          return `<li><div class="tt"><span>${esc(it.title)}</span>${it.mark ? `<span class="mk">${esc(it.mark)}</span>` : ""}</div>${it.meta ? `<div class="mt">${esc(it.meta)}</div>` : ""}${body ? `<div class="bd md">${body}</div>` : ""}</li>`;
        })
        .join("")}</ul>`;
    }
    case "checklist": {
      if (!b.items.length) return `<p class="empty">${esc(b.empty ?? "Nada para mostrar.")}</p>`;
      return `<ul class="check">${b.items
        .map(
          (it) =>
            `<li${it.done ? ' class="done"' : ""}><span class="bx">${it.done ? "✓" : ""}</span><span>${esc(it.title)}</span>${it.meta ? `<span class="mt">${esc(it.meta)}</span>` : ""}</li>`,
        )
        .join("")}</ul>`;
    }
  }
}

export function renderReportHtml(doc: ReportDoc, opts: { fontCss?: string } = {}): string {
  const h2 = sectionCounter();
  const sections = doc.sections.map((s) => `<section${s.pageBreak ? ' class="pb"' : ""}>${h2(s.title)}${s.blocks.map(block).join("")}</section>`).join("");
  return `<!doctype html><html lang="es-AR"><head><meta charset="utf-8"><title>${esc(doc.title)}</title>
<style>${opts.fontCss ?? ""}${PAPER_CSS}${CSS}</style></head><body>
${letterhead(doc.brand, { sub: "Uso interno" })}
<div class="hero">
<div class="rule"></div>
<p class="eyebrow">${esc(doc.eyebrow)}</p>
<h1>${esc(doc.title)}</h1>
<p class="muted">${doc.subtitle ? `${esc(doc.subtitle)} · ` : ""}Preparado el <span class="num">${esc(formatDate(doc.generatedOn))}</span>.</p>
</div>
${doc.facts?.length ? facts(doc.facts) : ""}
${sections}
<p class="closing"><span>${esc(doc.closing ?? "Datos reales registrados en AGENCYOS al momento de generar el informe.")}</span></p>
</body></html>`;
}

export function reportHeaderFooter(doc: Pick<ReportDoc, "brand" | "title" | "short" | "generatedOn">, fontCss = "") {
  return pageChrome({
    brand: doc.brand,
    fontCss,
    right: esc(doc.short ?? doc.title),
    footerLeft: `${esc(doc.brand.name)} · ${esc(formatDate(doc.generatedOn))} · Uso interno`,
  });
}

export async function renderReportPdf(doc: ReportDoc): Promise<Buffer> {
  const fontCss = docFontCss();
  const html = renderReportHtml(doc, { fontCss });
  const { header, footer } = reportHeaderFooter(doc, fontCss);
  return htmlToPdf(html, { headerTemplate: header, footerTemplate: footer });
}

/** Nombre de archivo seguro: «informe-ventas-2026-12.pdf». */
export function reportFileName(...parts: (string | number | null | undefined)[]) {
  return `${parts
    .filter((p) => p !== null && p !== undefined && p !== "")
    .map((p) =>
      String(p)
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, ""),
    )
    .filter(Boolean)
    .join("-")
    .slice(0, 90)}.pdf`;
}
