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

## Secretos
Nunca en el repositorio (gitleaks en CI). Credenciales humanas: solo referencias a Bitwarden.
