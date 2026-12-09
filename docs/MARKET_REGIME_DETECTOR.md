# Detector de régimen de mercado

Pantalla: **Trading → Régimen** (`/trading/regimen`). Motor puro: `core/trading/regime.ts`. Herramienta MCP: `ver_trading_activo`.

## Clasificación (dos ejes, más el rango)
- **Tendencia:** alcista, bajista, lateral, transición o sin datos suficientes. Evidencia:
  - precio contra la EMA lenta;
  - EMA rápida contra la lenta;
  - pendiente de la EMA rápida (5 velas);
  - RSI 14 contra 50;
  - ADX: por encima del umbral confirma la tendencia, por debajo del umbral bajo indica lateral.
- **Volatilidad:** alta, normal o baja, según el **percentil histórico del ATR %**, calculado solo con velas anteriores.
- **Rango:** compresión, expansión o normal, según el percentil del ancho de Bollinger.
- Se combinan: por ejemplo, «Tendencia alcista + volatilidad alta».

## Lo que se muestra
- Régimen actual con **cada evidencia a favor y en contra** (valor y qué indica).
- «Acuerdo»: cuántas señales coinciden, por ejemplo 4 de 5. **No es una probabilidad**, y la pantalla lo dice.
- **Varias temporalidades** (las que la serie permite, de 1 m a semanal): alineadas o en conflicto, con un resumen.
- **Historia:** tramos de cada régimen con fecha, duración, volatilidad y rendimiento del tramo.
- **Qué pasó después de cada régimen** en la historia del activo: rendimiento siguiente promedio y cantidad de casos. Es la forma honesta de calibrar la clasificación.
- **Estrategias según el régimen:** resultado de cada prueba guardada segmentado por el régimen de entrada, con la cantidad de operaciones (muestra chica = advertencia).

## Alertas
Tipo «cambio de régimen» en Trading → Alertas. Salta una sola vez por cambio, con tiempo de espera.

## Parámetros
Por defecto:
- EMA 20/50;
- ADX 14 con umbrales 25 y 20;
- percentiles de volatilidad sobre 252 velas, con altos sobre 80 y bajos debajo de 20.

## Pendiente
- **Analista de contexto con IA** (texto narrativo): necesita proveedor de IA. Hoy la explicación es la lista de evidencias.
- **Volume Profile** como evidencia: no implementado.

## Pruebas
- `tests/unit/trading-core.test.ts`: tendencia sintética, sin mirar el futuro y percentiles.
- `tests/integration/trading.test.ts`: MCP `ver_trading_activo`.
