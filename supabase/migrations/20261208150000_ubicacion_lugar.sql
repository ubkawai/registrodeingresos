-- Dónde se queda cada acampante dentro de lo que alquila su grupo.
-- Hasta ahora solo se guardaba el bungalow; un lugar entero sin bungalows
-- (p. ej. Casa Grande) no se podía distinguir de la lista general.
--   bungalow_id    → en ese bungalow
--   lugar_id       → en ese lugar entero (sin bungalow)
--   ninguno        → lista general del grupo
-- Se puede volver a ejecutar sin error.

ALTER TABLE public.scanned_records
  ADD COLUMN IF NOT EXISTS lugar_id UUID REFERENCES public.lugares(id) ON DELETE SET NULL;
