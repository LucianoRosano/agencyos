-- Producto vendible (vuelta 24). Solo agrega datos; no borra ni cambia nada existente.
-- 1. Persona de contacto: antes el nombre del dueño estaba fijo en el código; ahora sale de la configuración.
UPDATE workspace w SET settings = w.settings || jsonb_build_object('contactName', u.name)
FROM membership m
JOIN "user" u ON u.id = m.user_id
WHERE m.workspace_id = w.id
  AND m.role = 'owner'
  AND NOT (w.settings ? 'contactName')
  AND coalesce(trim(u.name), '') <> '';
--> statement-breakpoint
-- 2. Las secciones que antes no se podían apagar ahora son módulos. Los workspaces existentes las mantienen prendidas
--    (se apagan en Configuración → Módulos).
UPDATE workspace SET enabled_modules = (
  SELECT array_agg(DISTINCT m) FROM unnest(
    enabled_modules || ARRAY['central','business','reports','decide','shops','ventures','intel','control','invest','trading','fx','life']
  ) AS m
);
