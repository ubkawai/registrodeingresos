-- Reserva del Sheet vinculada a cada lista de Eventos.
-- Al registrar el primer DNI se busca la reserva del grupo en la hoja de
-- reservas (Edge Function reservas-sheet) y la lista toma sus fechas, su
-- destino y el cupo (Asistentes). Los que pasan del cupo no se rechazan: van
-- al mismo grupo en la lista anexa.

ALTER TABLE public.scan_lists
  ADD COLUMN reserva_id TEXT,
  ADD COLUMN reserva_cupo INTEGER CHECK (reserva_cupo > 0),
  -- Copia de lo que se mostró al vincular: cliente, institución, sede,
  -- fechas, asistentes y alojamientos (sin montos ni datos de contacto)
  ADD COLUMN reserva JSONB;

ALTER TABLE public.scanned_records
  ADD COLUMN anexo BOOLEAN NOT NULL DEFAULT false;

-- El servidor decide si cada DNI entra en el cupo o en la lista anexa, así
-- dos equipos escaneando a la vez no pasan del cupo. Se bloquea la fila de la
-- lista mientras se cuenta.
CREATE OR REPLACE FUNCTION public.scanned_records_cupo()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_cupo INTEGER;
BEGIN
  SELECT reserva_cupo INTO v_cupo
  FROM public.scan_lists
  WHERE id = NEW.scan_list_id
  FOR UPDATE;

  IF v_cupo IS NULL THEN
    NEW.anexo := false;
  ELSE
    NEW.anexo := (
      SELECT count(*) FROM public.scanned_records
      WHERE scan_list_id = NEW.scan_list_id AND NOT anexo
    ) >= v_cupo;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER scanned_records_cupo
BEFORE INSERT ON public.scanned_records
FOR EACH ROW EXECUTE FUNCTION public.scanned_records_cupo();
