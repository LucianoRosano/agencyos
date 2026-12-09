# Radar tecnológico

Pantalla: **Central → Evolución → Radar** (`/central/evolucion/radar`). Tabla: `tech_radar_item`.

## Anillos
- **Adoptar:** conviene incorporarla.
- **Probar:** vale la pena una prueba acotada.
- **Evaluar:** necesita más investigación.
- **Esperar:** no conviene todavía.
- **Descartar:** no aporta lo suficiente o tiene riesgos.

## Campos
- nombre, descripción, categoría y anillo;
- página oficial, documentación y repositorio;
- fecha de detección y última revisión;
- estado de mantenimiento, licencia y precio;
- dependencias y compatibilidad con la arquitectura;
- beneficios, limitaciones, riesgos y alternativas;
- recomendación;
- origen: «en uso» (sincronizado), manual o agente.

## Cómo se alimenta
- **Automático y honesto:** cada informe semanal sincroniza las dependencias de producción en uso (versión instalada, última, licencia y avisos) como elementos «en uso». No inventa tecnologías nuevas.
- **Manual:** lo cargás desde la pantalla. No permite duplicados por nombre.
- **Con IA** (cuando haya clave): el agente `ai_scout` de la Central propone candidatos, que quedan como «Evaluar» hasta que decidas.

## Reglas
- Una tecnología nueva o popular no entra sin revisar estabilidad, seguridad, mantenimiento, costo, licencia y utilidad.
- Lo que genera costo recurrente va al nivel 3 (aprobación humana).
- Borrar va a la papelera, con deshacer.
