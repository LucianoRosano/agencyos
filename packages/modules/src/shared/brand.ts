import { type Ctx, firstName } from "@agencyos/core";
import { schema } from "@agencyos/db";
import type { WorkspaceSettings } from "@agencyos/db/schema";
import { asc, eq } from "drizzle-orm";
import { getDb } from "./db";

/** Nombre del producto: se usa solo cuando el negocio todavía no cargó el suyo. */
export const PRODUCT_NAME = "AGENCYOS";

export type Brand = {
  /** Nombre del negocio tal como lo ven los clientes (PDFs, portal, correos). */
  name: string;
  initials: string;
  /** Frase corta debajo del nombre (p. ej. «Desarrollo web»). */
  tagline: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  city: string | null;
  footer: string | null;
  /** Cómo nombrar a la persona de contacto en los textos («Escribile a …»): nombre de pila, o el del negocio. */
  contact: string;
  /** Nombre completo de la persona de contacto, si se cargó. */
  contactName: string | null;
};

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "A";

const clean = (v: string | null | undefined) => (v ?? "").trim() || null;

/**
 * Marca hacia el cliente a partir de la configuración del workspace (Configuración → Tu negocio).
 * Sin datos de nadie por defecto: si no hay nombre, se usa el del producto.
 */
export function brandFromSettings(s: WorkspaceSettings | null | undefined, fallbackName: string = PRODUCT_NAME): Brand {
  const name = clean(s?.agencyName) ?? fallbackName;
  const contactName = clean(s?.contactName);
  return {
    name,
    initials: initialsOf(name),
    tagline: clean(s?.agencyTagline),
    email: clean(s?.agencyEmail),
    phone: clean(s?.agencyPhone),
    website: clean(s?.agencyWebsite),
    city: clean(s?.agencyCity),
    footer: clean(s?.quoteFooter),
    contact: (contactName && firstName(contactName)) || name,
    contactName,
  };
}

/** Marca del workspace del contexto. */
export async function workspaceBrand(ctx: Pick<Ctx, "workspaceId">): Promise<Brand> {
  return brandOf(ctx.workspaceId);
}

/** Marca de un workspace por id (páginas públicas que ya conocen el workspace: presupuesto, invitación, portal). */
export async function brandOf(workspaceId: string): Promise<Brand> {
  const [w] = await getDb().select({ settings: schema.workspace.settings }).from(schema.workspace).where(eq(schema.workspace.id, workspaceId));
  return brandFromSettings(w?.settings);
}

/**
 * Marca de la instalación, para páginas públicas sin sesión (login, legales, comercios).
 * Cada comprador tiene su propia instalación con un único negocio dueño: se usa el primero creado.
 */
export async function installBrand(): Promise<Brand> {
  try {
    const [w] = await getDb().select({ settings: schema.workspace.settings }).from(schema.workspace).orderBy(asc(schema.workspace.createdAt)).limit(1);
    return brandFromSettings(w?.settings);
  } catch {
    return brandFromSettings(null);
  }
}

/** Workspace dueño de la instalación (el primero creado), para lo que llega de páginas públicas sin sesión. */
export async function installWorkspaceId(): Promise<string | null> {
  const [w] = await getDb().select({ id: schema.workspace.id }).from(schema.workspace).orderBy(asc(schema.workspace.createdAt)).limit(1);
  return w?.id ?? null;
}

/** Reemplaza {{negocio}}, {{contacto}} y {{rubro}} en textos base (prompts de agentes, plantillas internas). */
export function withBrand(text: string, b: Pick<Brand, "name" | "contact" | "tagline">): string {
  return text
    .replaceAll("{{negocio}}", b.name)
    .replaceAll("{{contacto}}", b.contact)
    .replaceAll("{{rubro}}", b.tagline ?? "servicios digitales");
}
