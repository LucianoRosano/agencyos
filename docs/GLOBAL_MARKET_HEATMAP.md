# Mapa de mercados (Global Market Heatmap)

Pantalla: **Trading → Mercados** (`/trading/mercados`). Cálculo: `heatmap()` en `modules/trading/queries.ts` y `detectAnomalies()` en `core/trading/stats.ts`.

## Qué hay
- **Mapa de rectángulos** (algoritmo squarify propio, `components/trading/treemap.ts`, probado).
  - Color = variación porcentual en el período, con escala según el período.
  - Tamaño: igual para todos, por volatilidad (20 velas) o por actividad relativa (volumen contra su promedio, solo si hay volumen).
  - Si un activo no tiene el dato del tamaño elegido, se dice cuántos quedan afuera.
- **Períodos:** 1 h, 4 h, 1 día, 1 semana, 1 mes, 3 meses, en el año y 1 año. Solo aparecen los que la resolución del activo permite.
- **Grilla de rendimiento:** símbolo, último precio, variación, volatilidad, «tendencia» (precio contra su media de 50, explicada como tal), estado del mercado y proveedor.
- **Clases:** cripto, Forex, índices, tasas, materias primas, futuros (los CSV), con filtro por clase.
- **Movimientos inusuales**, comparando la última vela cerrada contra las anteriores (sin incluirla):
  - variación con |z| alto;
  - volumen muy superior al promedio;
  - rango inusual;
  - volatilidad en expansión.
  
  Cada uno muestra magnitud, referencia histórica y método. **No es una señal de compra o venta.**
- **Fortaleza de monedas y correlaciones:** en Trading → Forex (`currencyStrength`, `correlationMatrix`, `correlationShifts`). La fortaleza usa todos los cruces disponibles, no un par solo. Su limitación se aclara en pantalla: con datos de referencia diarios del BCE, la fortaleza es diaria.
- Cada celda abre el activo en el **terminal** con su temporalidad.

## Lo que no hay (y por qué)
- **Capitalización, sectores y peso en índices de acciones:** ninguna fuente conectada los da con licencia para mostrar. La pantalla lo dice. Se habilita con un proveedor de acciones (`DATA_SOURCES.md`).
- **Futuros intradía por contrato:** solo los que importes por CSV. No se suman volúmenes de contratos distintos.

## Pruebas
- `tests/unit/trading-treemap.test.ts`: áreas proporcionales y sin superposición.
- `tests/unit/trading-core.test.ts`: anomalías sin mirar la vela propia.
- e2e `51-trading` (todas las pantallas).
