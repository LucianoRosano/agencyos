/**
 * PDF mínimos válidos para las pruebas (sin dependencias): texto en Helvetica con acentos (WinAnsi) en una o varias
 * páginas, o una página sin texto (como un escaneo).
 */
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

function build(pageStreams: string[]): Buffer {
  const n = pageStreams.length;
  // 1 catálogo, 2 páginas, 3 fuente, después página + contenido por cada hoja
  const objs: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pageStreams.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}] /Count ${n} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
  ];
  for (const [i, stream] of pageStreams.entries()) {
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`);
    objs.push(`<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`);
  }
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (const [i, o] of objs.entries()) {
    offsets.push(Buffer.byteLength(out, "latin1"));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  }
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}

/** Una página por cada lista de renglones (cada renglón en su línea, con acentos). */
export function makePdf(pages: string[][]): Buffer {
  return build(pages.map((lines) => ["BT", "/F1 11 Tf", "15 TL", "56 780 Td", ...lines.map((l) => `(${esc(l)}) Tj T*`), "ET"].join("\n")));
}

/** Una página sin texto (solo un rectángulo): como un PDF escaneado. `seed` hace cada archivo distinto (sin duplicados). */
export function blankPdf(seed: number | string = 0): Buffer {
  const n = typeof seed === "number" ? seed : [...seed].reduce((a, c) => a + c.charCodeAt(0), 0);
  return build([`% ${String(seed).replace(/[\r\n]/g, " ")}\n0.8 g 56 ${500 + (n % 200)} 480 280 re f`]);
}

/** Contrato de ejemplo (2 páginas) con fechas, montos, CUIT, email, teléfono y web: lo usan la integración y la e2e. */
export function contractPdf(ref = ""): Buffer {
  return makePdf([
    [
      "Contrato de mantenimiento web - Panadería La Espiga",
      "",
      "El presente contrato regula el mantenimiento mensual del sitio de la Panadería La Espiga.",
      "El servicio incluye actualizaciones de WordPress, copias de seguridad semanales y soporte por WhatsApp.",
      "El abono mensual del mantenimiento es de $ 85.000 y se ajusta cada tres meses por inflación.",
      "La Panadería La Espiga, CUIT 30-71234567-1, designa como contacto a Marta Gómez.",
      "Email de contacto: marta@laespiga.com.ar · Tel. +54 9 11 5555-1234 · Web: https://laespiga.com.ar",
    ],
    [
      "El contrato comienza el 01/02/2027 y vence el 31 de enero de 2028.",
      "La renovación del dominio laespiga.com.ar se paga antes del 15/03/2027 y cuesta USD 25.",
      "Las copias de seguridad del mantenimiento se guardan durante noventa días en un servidor externo.",
      "Cualquier cambio fuera del mantenimiento se presupuesta aparte y se aprueba por escrito.",
      ...(ref ? [`Referencia interna ${ref}.`] : []),
    ],
  ]);
}
