-- Listas de invitados en espera.
-- En Eventos se pueden subir varias listas de invitados (Excel, CSV o PDF)
-- antes de que lleguen los grupos. Al escanear el primer DNI, sin lista
-- abierta, se busca en cuál de estas listas está: esa se vuelve la lista de
-- invitados de la lista abierta (scan_lists.padron) y sale de la espera.
CREATE TABLE public.listas_espera (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  archivo TEXT NOT NULL,
  -- Cabecera del Excel: institución, fechas, RUC y DNI del responsable
  organizacion TEXT,
  fecha_inicio DATE,
  fecha_fin DATE,
  ruc TEXT,
  dni_responsable TEXT,
  -- [{ "dni": "12345678", "nombre": "..." }], igual que scan_lists.padron
  personas JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_listas_espera_user ON public.listas_espera(user_id, created_at);

ALTER TABLE public.listas_espera ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Ver sus listas en espera" ON public.listas_espera
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Subir sus listas en espera" ON public.listas_espera
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Quitar sus listas en espera" ON public.listas_espera
  FOR DELETE USING (auth.uid() = user_id);

-- Los otros equipos de la misma cuenta ven la bandeja al instante
ALTER PUBLICATION supabase_realtime ADD TABLE public.listas_espera;
