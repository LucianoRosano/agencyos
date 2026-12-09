# Seguridad

Política y diseño completos: `docs/08-seguridad.md`. Lista de verificación: `docs/SECURITY-CHECKLIST.md`. Este archivo resume lo que importa para los datos personales.

## Datos personales (Vida)
- **Solo el dueño**: todo lo de Vida usa el recurso `life`; Salud usa además su propio recurso `health`. Un admin o colaborador no lo ve, ni en la papelera, ni en búsquedas, ni en enlaces o comentarios.
- **Claude por MCP**: solo con alcances explícitos. `read:life` no está incluido en `read:all`; `read:health` no está incluido ni en `read:all` ni en `read:life`. Un token de solo lectura no escribe nada (tampoco el perfil derivado).
- **Cifrado en la base** (AES-GCM con `APP_ENCRYPTION_KEY`): texto del diario, pros y contras de decisiones, notas de entrenamientos. La actividad no guarda esos contenidos.
- **Módulos apagados** (Vida → Ajustes → Privacidad): dejan de mostrarse y de usarse para sugerencias; no se borran.
- **Exportar** lo personal pide la contraseña otra vez y queda registrado en la actividad. El archivo incluye texto íntimo descifrado: guardalo en un lugar seguro.
- **Nada se ejecuta solo**: ningún motor de Vida compra, paga, reserva, transfiere ni manda mensajes. Las sugerencias son eso.
- **Información externa** (CSV importados, documentos, páginas, conectores) se guarda como dato y se trata como no confiable; ningún motor de Vida actúa por lo que diga ese contenido.

## Trading
- **No existe operación real:** no hay código que envíe órdenes a un broker ni lugar para guardar sus claves. Ver `docs/RISK_CONTROLS.md` y `docs/API_INTEGRATIONS.md`.
- Recurso `trading` solo del dueño. El alcance MCP `read:trading` no está en `read:all` y no hay alcance de escritura para agentes.
- **Reglas de riesgo, freno de emergencia y modos: solo una persona** (`actor.type = "user"`). El worker, los agentes y MCP reciben `forbidden`.
- Las órdenes simuladas pasan siempre por las reglas, el freno y `clientOrderId` contra duplicados. Las operaciones del diario no se pueden borrar (no existe esa acción); solo se completan notas, errores, stop y objetivo.
- Datos externos (precios, noticias, CSV, RSS) son **no confiables**: se validan con Zod; los enlaces de RSS solo se guardan si son https; nada de su contenido cambia permisos ni configuraciones.

## Mejora continua
- Nivel 1 (análisis) automático. Nivel 3 (desplegar, permisos, costos, borrar, trading real, envíos) solo con aprobación humana.
- **El sistema no puede elevar su propio nivel de autonomía:** no existe acción para eso, y los estados de decisión exigen un usuario.
- No ejecuta código generado: las correcciones las hace Claude Code en ramas, con pruebas y revisión.
- La revisión de dependencias consulta el registro público de npm. No instala ni actualiza nada.

## Secretos
Nunca en el repositorio (gitleaks en CI). Credenciales humanas: solo referencias a Bitwarden.
