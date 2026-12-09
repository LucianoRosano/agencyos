# Academia y repaso del pasado (Trading Simulator Academy)

Pantallas:
- **Trading → Repaso** (`/trading/repaso`);
- **Trading → Academia** (`/trading/academia`).

Motor: `modules/trading/sim.ts` (`startReplay`, `stepReplay`, `placeReplayOrder`, `finishReplayEvaluated`) y `core/trading/academy.ts`.

## Repaso sin ver el futuro
- Elegís el activo, la temporalidad, el momento de inicio (hora argentina), el capital ficticio y, si querés, un desafío.
- **El servidor solo entrega velas hasta el cursor** (`cursor_ts`). El navegador nunca recibe las posteriores, y los indicadores se calculan sobre lo visible.
- Controles: +1, +5 y +20 velas; reproducir y pausar con velocidad; terminar y evaluar.
- **Volver atrás** solo si lo habilitaste al empezar, y nunca antes de tu última operación. Así no se puede «deshacer» un resultado.
- **Órdenes:** mercado (entra a la apertura de la vela siguiente, al avanzar), límite y stop, con stop loss y objetivo.
  - Se aplican spread, comisión y deslizamiento del activo.
  - En futuros, el valor del punto es el del contrato (por ejemplo, MES = USD 5).
  - Pasan por las reglas de riesgo y el freno de emergencia.
  - `clientOrderId` evita duplicados.
- **Diario de cada orden** (opcional): qué estoy viendo y qué invalidaría la idea, confianza (1 a 5) y si sigo el plan.
- **Al terminar:** lo abierto se cierra al último precio visto y se calcula el resultado. El repaso y sus operaciones quedan en el diario con origen «repaso», separados del papel.

## Desafíos
Niveles inicial, intermedio y avanzado. Ejemplos:
- riesgo constante;
- una sesión sin pasarse;
- plan antes de entrar;
- caída controlada;
- ganar más de lo que se arriesga;
- sin revancha;
- consistencia profesional.

Cada uno tiene objetivo, reglas y criterios medibles sobre tus operaciones (no solo ganancia). El resultado dice qué criterio se cumplió y cuál no.

## Conceptos
Lecciones cortas por tema: riesgo y R, apalancamiento y margen, pips y lotes, sesiones y horario de verano, especificaciones de futuros, series continuas, estructura, patrones de velas, volumen y delta, sesgos de backtest, conducta y datos macro.

Cada una aclara que es **educación, no recomendación**.

## Conducta (sin diagnósticos)
El diario de trading detecta patrones en tus registros:
- exceso de operaciones;
- operar enseguida después de una pérdida;
- operaciones sin stop;
- fuera de horario;
- cambios de estrategia;
- tamaño inconsistente.

Muestra las operaciones concretas que lo respaldan. **No hace diagnósticos psicológicos.**

## Pendiente
- **Entrenador con IA** (resumen narrativo y ejercicios sugeridos): necesita proveedor de IA. Hoy el feedback es por reglas y criterios.
- **Noticias en el repaso:** solo las de fuentes oficiales guardadas y anteriores al cursor (todavía no se muestran dentro del repaso).

## Pruebas
- `tests/unit/trading-sim.test.ts`.
- `tests/integration/trading.test.ts`: cursor, orden pendiente, duplicada, sin volver atrás y desafío evaluado.
- e2e `51-trading`: empezar, avanzar 5 velas y evaluar.
