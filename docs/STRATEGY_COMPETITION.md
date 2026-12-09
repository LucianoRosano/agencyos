# Arena de estrategias (Strategy Competition)

Pantallas:
- **Trading → Estrategias** (biblioteca, constructor, versiones y pruebas);
- **Trading → Arena** (competencias).

Motor: `core/trading/validation.ts` (`runArena`, `leaderboard`) y `modules/trading/lab.ts`.

## Biblioteca
Cada estrategia guarda:
- nombre, descripción e hipótesis;
- activo y temporalidad;
- reglas como datos (entrada larga y corta, filtros, stop, objetivo, trailing, máximo de velas, tamaño por riesgo);
- estado: borrador, en prueba, validada o descartada;
- versiones inmutables con nota del cambio, e historial.

Hay 11 plantillas en 6 familias: tendencia, reversión, momentum, price action, Forex por sesión y futuros (rango de apertura, reversión a VWAP).

## Competencia
- Todas las estrategias corren sobre **los mismos datos, el mismo período, los mismos costos y la misma ejecución**. La configuración y la versión de cada estrategia quedan guardadas, así que se puede volver a correr igual.
- Métricas por estrategia, en todo el período, adentro y afuera de la muestra: las de `TRADING_ENGINE.md` §6, más los meses positivos.
- **Puntaje configurable** (pesos por defecto): rendimiento en R ×1, riesgo (caída) ×1,5, ajustado por riesgo (Sortino) ×1, consistencia ×1, **robustez (resultado fuera de muestra) ×2** y tamaño de muestra ×1. El puntaje es un ranking relativo dentro de la competencia; se muestran además todas las métricas sueltas.
- **Banderas:**
  - «Muestra chica (< 30 operaciones)»;
  - «Fuera de muestra no gana»;
  - «Cae mucho fuera de muestra: posible sobreoptimización».
- **Robustez completa** de cada versión, desde su informe de prueba: walk-forward, Monte Carlo, sensibilidad y resultado por régimen (`TRADING_ENGINE.md` §7).
- **Evolución:** una versión nueva no reemplaza a la anterior. Se comparan en la tabla de versiones y la estrategia pasa a «validada» solo si lo marcás vos.

## Integridad
- Sin mirar el futuro (entrada en la vela siguiente) y sin probar sin costos.
- Series continuas de futuros identificadas por método.
- Velas ambiguas contadas.
- Advertencia por muestra chica.

## Pendiente
- **Analista de estrategias con IA:** hoy los hallazgos son reglas deterministas (banderas y cortes). Un análisis narrativo con IA necesita un proveedor de IA configurado y no puede cambiar métricas. Ver `ROADMAP.md`.

## Pruebas
- `tests/unit/trading-sim.test.ts`: misma data y costos, banderas y ranking.
- `tests/integration/trading.test.ts`: plantillas, prueba y competencia.
- e2e `51-trading`: estrategia desde plantilla, prueba con supuestos.
