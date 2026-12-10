-- Marca a los responsables de área (jefes) para distinguirlos en la lista
-- de Trabajadores. Solo es informativo: no cambia permisos ni asistencia.
ALTER TABLE public.trabajadores
  ADD COLUMN IF NOT EXISTS es_responsable BOOLEAN NOT NULL DEFAULT false;
