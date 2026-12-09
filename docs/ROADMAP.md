# Roadmap

El plan original está en `docs/10-roadmap.md` (fases F0–F6, todas hechas). Este archivo lleva **lo que sigue**, en orden de valor para tu vida y tu negocio. Nada de esto está hecho.

## Primero (depende de vos)
1. **VPS y dominio** → staging → producción con tu aprobación (`docs/DEPLOYMENT.md`). Sin esto nada corre 24/7.
2. **Brevo** (emails) y **API key de Anthropic** con tope (agentes y tutor).

## Vida inteligente (siguiente vuelta)
1. **Fotos privadas** en Hogar y Experiencias (archivo privado de Vida, no visible para admins).
2. **Importar Apple Health** desde el `export.zip` del iPhone (lectura en streaming).
3. **Borrar un módulo completo** y **retención** configurable del diario.
4. **Avisos opcionales** de turnos de salud y mantenimiento del hogar (worker, con frecuencia y pausa), solo si los querés.
5. **Atajo de Siri** para capturar en la Bandeja con un token.

## Trading (siguiente vuelta, en orden)
1. **OANDA (práctica)** con tu token → Forex intradía con bid/ask, spread y monitor de spread.
2. **Agentes con IA** (cuando haya API key): analista de mercado y de estrategias, entrenador del repaso, informe diario y debate entre agentes. Siempre usan datos guardados y no cambian métricas.
3. **Ficha única por activo** y **centro de mando configurable**.
4. **Sandbox aislado** para estrategias en Python (fuera del servidor principal, con tiempo y memoria limitados).
5. **Datos con costo**, solo si los aprobás: futuros CME (Databento o broker), calendario con consenso, noticias de agencias.
6. **Brokers:** primero solo lectura (cuentas, posiciones, historial). La operación real queda **apagada** hasta una decisión explícita tuya, con 2FA y freno de emergencia.

## Mejora continua (siguiente vuelta)
1. Desplegar el worker, para que salud, propuestas e informe corran solos.
2. Valoración de calidad por ejecución de agente (útil / no útil) para completar el puntaje.
3. Banco de pruebas fijo para comparar prompts y modelos antes de cambiar una versión estable.
4. Búsqueda de tecnologías nuevas con IA (agente `ai_scout`) que entran al radar como «Evaluar».

## Negocio
Ver `docs/PENDIENTES-LUCIANO.md` → «Ideas para hacer crecer el negocio».
