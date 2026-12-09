# Fuentes de datos de Trading

Verificadas desde el entorno de desarrollo el 09/12/2026. **Ningún dato se inventa.** Cada cotización muestra:
- proveedor;
- tipo de precio (último operado, medio, referencia, ajuste o cierre publicado);
- demora conocida;
- hora de la última vela.

Si no hay fuente, se dice «no disponible». Variables para tests y desarrollo:
- `TRADING_PROVIDERS_DISABLED=1` corta toda salida a la red;
- `TRADING_*_URL` permite cambiar cada base.

## Conectadas (gratis, sin clave)
| Proveedor | Qué se usa | Tipo de precio | Resolución | Licencia y uso |
|---|---|---|---|---|
| **Binance** (`data-api.binance.vision`, solo datos de mercado) | Velas spot de cripto (BTC, ETH, etc.), ticker de 24 h, libro (profundidad) y últimas operaciones | Último operado | Desde 1 s, con volumen y **volumen comprador agresor** real | Datos públicos de mercado; no se redistribuyen fuera de la app. Es **una bolsa**, no «el precio universal» de la cripto |
| **BCE vía Frankfurter** (`api.frankfurter.dev`) | Tipos de cambio de referencia contra EUR (USD, JPY, GBP, CHF, AUD, CAD, NZD); los cruces se calculan | **Referencia** (fijación diaria ~16:00 CET, no operado) | Diario, un valor por día: se dibuja **línea**, nunca velas | Datos públicos del BCE |
| **FRED** (`fredgraph.csv` público) | Tasas (2, 10 y 30 años, fondos federales), índice amplio del dólar, VIX, S&P 500, Nasdaq, WTI, oro, CPI, desempleo y nóminas | Cierre publicado o valor oficial | Diario o mensual | Algunas series tienen derechos de terceros (S&P, Dow Jones): uso personal, sin redistribución |
| **CFTC** Public Reporting (Socrata) | COT Legacy (comerciales, no comerciales, no reportables, interés abierto) y TFF | Oficial semanal (martes; se publica el viernes) | Semanal | Dominio público |
| **RSS oficiales** | Fed (política monetaria y discursos) y BCE (prensa) | Texto | — | Se guardan título, enlace y fecha; se clasifica por palabras clave. **Hechos**, no interpretación |
| **CSV importado por vos** | Cualquier serie que exportes de tu plataforma o broker | Lo que declares (medio, último, ajuste…) | La del archivo | Vos sos responsable de poder usarla. Se marca «Importado por vos (CSV)» |

## No conectadas (y por qué)
| Necesidad | Opción | Costo | Cómo habilitarla |
|---|---|---|---|
| Forex intradía con bid/ask | OANDA v20 (cuenta de práctica) | Gratis con cuenta y token | Crear la cuenta de práctica, guardar el token en Bitwarden y cargarlo como `OANDA_TOKEN` en el servidor. Falta el adaptador (está diseñado en `providers.ts`) |
| Futuros CME intradía o en tiempo real | Databento, Rithmic o datos del broker (Tradovate, IBKR) | Pago más licencia de la bolsa (no profesional) | Decidir proveedor y presupuesto. **No hay fuente gratuita y licenciada.** Mientras tanto: CSV |
| Order flow (footprint, DOM, Time & Sales de futuros) | Igual que arriba, con tick y libro | Pago | Igual que arriba. **No se simula con velas** |
| Calendario económico con consenso y previsión | Trading Economics, Econoday u otros | Pago | Mientras tanto se muestran fechas y datos oficiales publicados (FRED); **no se inventan consensos** |
| Noticias de agencias (Reuters, Bloomberg, FT, CNBC, MarketWatch) | APIs comerciales | Pago o licencia | No se hace scraping. Solo RSS oficiales |
| Márgenes de futuros | CME publica tablas; no hay API gratuita estable | — | Se muestra «no disponible» |
| Acciones con capitalización y sector (mapa de calor) | Proveedores pagos | Pago | Sin eso, el mapa no muestra capitalización ni sectores |
| Yahoo Finance | No oficial | — | No se usa: respondió 429 y sus términos no lo permiten |

## Calidad
Ver `DATA_QUALITY.md`.
