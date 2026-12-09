# Proveedores de datos

El detalle está en **`DATA_SOURCES.md`**, para no duplicarlo. Ahí figuran qué se usa de cada proveedor, el tipo de precio, la resolución, la licencia y cómo habilitar lo pendiente.

Resumen:
- **Conectados (gratis):**
  - Binance (cripto desde 1 s, con volumen comprador);
  - BCE vía Frankfurter (referencia diaria de Forex);
  - FRED (tasas, índices, materias primas y macro);
  - CFTC (COT semanal);
  - RSS oficiales de la Fed y el BCE;
  - CSV importado por vos.
- **Pendientes (necesitan cuenta, licencia o pago):**
  - OANDA (Forex intradía con bid/ask);
  - futuros CME intradía y order flow (Databento, Rithmic o broker);
  - calendario con consenso;
  - agencias de noticias;
  - márgenes.
- **Arquitectura:** cada proveedor es una función de `packages/modules/src/trading/providers.ts` que devuelve velas normalizadas. El catálogo (`core/trading/catalog.ts`) declara, para cada activo, el proveedor, el tipo de precio, la demora, las temporalidades nativas y si trae volumen. Sumar un proveedor = una función más, entradas en el catálogo y su fila en `DATA_SOURCES.md`.
