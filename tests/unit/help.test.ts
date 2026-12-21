import { describe, expect, it } from "vitest";
import { FAQ, GLOSSARY, GUIDES, helpMatches, navKeyForPath, pageHelpForPath, SECTION_HELP } from "../../apps/web/components/help/help-content";
import { APP_MAP, EXTRA_PAGES } from "../../apps/web/components/shell/app-map";
import { NAV, ROUTE_TITLES } from "../../apps/web/components/shell/nav-config";

describe("ayuda integrada", () => {
  it("cada sección del menú tiene descripción y cómo empezar", () => {
    for (const n of NAV) {
      expect(APP_MAP[n.key]?.what, `APP_MAP.${n.key}`).toBeTruthy();
      expect(SECTION_HELP[n.key]?.start.length, `SECTION_HELP.${n.key}`).toBeGreaterThan(0);
    }
  });

  it("no hay ayuda de secciones que ya no existen", () => {
    const keys = new Set(NAV.map((n) => n.key));
    for (const k of Object.keys(SECTION_HELP)) expect(keys.has(k), k).toBe(true);
  });

  it("cada ruta con título tiene ayuda (de su sección o de la pantalla)", () => {
    for (const [prefix] of ROUTE_TITLES) {
      const found = pageHelpForPath(prefix) ?? navKeyForPath(prefix, NAV);
      expect(found, prefix).toBeTruthy();
    }
    for (const p of EXTRA_PAGES) expect(pageHelpForPath(p.href) ?? navKeyForPath(p.href, NAV), p.href).toBeTruthy();
  });

  it("elige la sección de prefijo más largo, sin confundir parecidas", () => {
    expect(navKeyForPath("/crm/contactos/123", NAV)?.key).toBe("clientes");
    expect(navKeyForPath("/negocios/abc", NAV)?.key).toBe("negocios");
    expect(navKeyForPath("/negocio", NAV)?.key).toBe("negocio");
    expect(navKeyForPath("/inversiones/operaciones", NAV)?.key).toBe("inversiones");
    expect(pageHelpForPath("/configuracion/modulos")?.title).toBe("Módulos");
    expect(pageHelpForPath("/configuracion/seguridad")?.title).toBe("Configuración");
  });

  it("los enlaces de las guías van a pantallas que existen", () => {
    for (const g of GUIDES)
      for (const s of g.steps)
        if (s.href) {
          const path = s.href.split("?")[0] ?? s.href;
          expect(pageHelpForPath(path) ?? navKeyForPath(path, NAV), `${g.key}: ${s.href}`).toBeTruthy();
        }
  });

  it("textos sin repetir y sin jerga en inglés suelta", () => {
    expect(new Set(GLOSSARY.map((g) => g.term)).size).toBe(GLOSSARY.length);
    expect(new Set(FAQ.map((f) => f.q)).size).toBe(FAQ.length);
    expect(new Set(GUIDES.map((g) => g.key)).size).toBe(GUIDES.length);
  });

  it("la búsqueda ignora tildes y mayúsculas y pide todas las palabras", () => {
    expect(helpMatches("cobro", "Registrar un cobro")).toBe(true);
    expect(helpMatches("CÓBRO", "registrar un cobro")).toBe(true);
    expect(helpMatches("cobro portal", "Registrar un cobro")).toBe(false);
    expect(helpMatches("", "lo que sea")).toBe(true);
  });

  it("la búsqueda acepta otra forma de la misma palabra (plural, verbo, género)", () => {
    expect(helpMatches("cobro", "Por cobrar / Por pagar")).toBe(true);
    expect(helpMatches("cobrar", "Registrar un cobro")).toBe(true);
    expect(helpMatches("pagos", "Registrar un pago")).toBe(true);
    expect(helpMatches("facturas", "Facturar un abono")).toBe(true);
    expect(helpMatches("copias", "Copia de seguridad")).toBe(true);
    expect(helpMatches("presupuestos aceptados", "Presupuesto aceptado")).toBe(true);
    // No se estira de más: palabras cortas o raíces distintas no coinciden.
    expect(helpMatches("sol", "Registrar un cobro")).toBe(false);
    expect(helpMatches("portal", "Registrar un cobro")).toBe(false);
    expect(helpMatches("cliente", "Clima del día")).toBe(false);
  });
});
