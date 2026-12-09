# Rendimiento de agentes

Pantalla: **Central → Evolución** (sección Agentes) y ficha de cada agente en la Central.

## Fuente
- `agent_run`: cada ejecución de un agente de IA, con estado, duración, tokens, costo, modelo y si necesitó intervención humana.
- Corridas de **motores propios** (sin IA): trading, salud, informes.

Ventana: últimos 30 días.

## Puntaje (`agentScore`, 0–100)
Solo con **5 o más ejecuciones**; si no, dice que faltan datos.

| Parte | Peso | Medida |
|---|---|---|
| Éxito | 50 % | 1 − fallas / ejecuciones |
| Sin intervención | 20 % | 1 − ejecuciones que pidieron a una persona / ejecuciones |
| Velocidad | 15 % | Mediana del resto / duración promedio (tope 1) |
| Costo | 15 % | Mediana del resto / costo por ejecución (tope 1; costo 0 = 1) |

- No cuenta tareas completadas: cuenta **cómo salieron**.
- **Exactitud y utilidad** necesitan tu valoración, y la pantalla dice que falta.

## Qué propone (vía el motor de mejora continua)
- Agentes que fallan seguido (`ai_failures`).
- Agentes cerca de su tope mensual (`ai_budget`).
- Agentes con un modelo caro para tareas cortas (`ai_model`). Propone **probar** uno más barato y **no lo cambia solo**.
- Integraciones que faltan para que un agente funcione (`integration`).

## Pendiente
- Valoración de calidad por ejecución (útil / no útil) para completar el puntaje.
- **Comparación de prompts y modelos** con casos de prueba fijos antes de reemplazar una versión estable. El versionado de prompts de agentes ya existe en la Central; falta el banco de pruebas.
