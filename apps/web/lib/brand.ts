import { brandFromSettings, installBrand } from "@agencyos/modules/shared/brand";
import { cache } from "react";

/** Marca del workspace del contexto (sesión de la app o del portal): ya viene con la configuración, sin otra consulta. */
export const ctxBrand = (c: { workspace: { settings: unknown } }) => brandFromSettings(c.workspace.settings as Parameters<typeof brandFromSettings>[0]);

/** Marca de la instalación para páginas sin sesión (login, legales, comercios). Una consulta por pedido. */
export const getInstallBrand = cache(installBrand);
