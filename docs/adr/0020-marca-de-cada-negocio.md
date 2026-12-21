# ADR 0020 · Marca de cada negocio (marca blanca)

**Estado:** aceptada · 21/12/2026 (vigesimocuarta vuelta: «que se pueda vender») · reemplaza a la [ADR 0008](0008-marca-hacia-clientes.md)

## Contexto
AGENCYOS se va a vender a otros negocios. Con la ADR 0008, el nombre, el monograma y los datos de contacto del dueño estaban escritos en el código. Aparecían en presupuestos, portal, invitaciones, mails, páginas legales y prompts de los agentes, así que el cliente de un comprador vería el nombre de otra persona.

## Decisión
- **Adentro** el sistema se llama **AGENCYOS**: menú, ayuda, autenticador, passkeys y asuntos de los avisos internos.
- **Hacia los clientes** se usa la marca del negocio, cargada en **Configuración → Tu negocio**:
  - nombre;
  - a qué se dedica;
  - persona de contacto;
  - email, teléfono, web y ciudad;
  - pie de los presupuestos.

  Las iniciales del monograma se calculan del nombre.
- Una sola fuente: `packages/modules/src/shared/brand.ts`.
  - `brandFromSettings` y `workspaceBrand` para lo que pertenece a un espacio de trabajo.
  - `installBrand` (el primer workspace de la instalación) para lo que no tiene contexto: login, legales, mails de autenticación y página del producto.
- **Sin datos de nadie por defecto.** Si el negocio no cargó su nombre, se muestra «AGENCYOS». Nunca un nombre, email o teléfono de una persona real.
- Los agentes de IA reciben `{{negocio}}`, `{{contacto}}` y `{{rubro}}`; las automatizaciones, los campos `negocio.*`.
- La migración 0043 copia el nombre del dueño como persona de contacto en los workspaces que ya existían, para que nada cambie para quien ya lo usaba.

## Consecuencias
- Regla para el código nuevo: **ningún texto con datos de un negocio concreto**. Lo que ve un cliente pasa por la marca.
- Los términos y la privacidad usan el nombre del negocio, pero siguen siendo un texto base que cada negocio revisa con su abogado.
- El nombre en la app del autenticador y en las passkeys sigue siendo «AGENCYOS»: es el nombre del sistema que usa el equipo, no lo que ve el cliente final.
