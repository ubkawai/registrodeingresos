-- La estadía de una lista se cierra sola cuando el grupo se va.
-- En el último día de la estadía (fecha_fin, hora de Lima) o después, cada
-- salida que se marca en la Puerta revisa la lista: si ya no queda nadie
-- dentro (todos tienen su última marca como salida), la lista se cierra
-- (closed_at, si faltaba) y se termina la estadía (estadia_fin_at). Así deja
-- de aparecer en la Puerta sin tener que cerrarla a mano.
-- Antes del último día no se cierra nada: el grupo entero puede salir de
-- paseo y regresar. Se puede volver a ejecutar sin error.

CREATE OR REPLACE FUNCTION public.cerrar_lista_si_salieron()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_lista public.scan_lists%ROWTYPE;
BEGIN
  IF NEW.tipo <> 'salida' THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_lista
  FROM public.scan_lists
  WHERE id = NEW.scan_list_id
  FOR UPDATE;

  IF v_lista.id IS NULL
     OR v_lista.estadia_fin_at IS NOT NULL
     OR v_lista.fecha_fin IS NULL
     OR (now() AT TIME ZONE 'America/Lima')::date < v_lista.fecha_fin THEN
    RETURN NEW;
  END IF;

  -- ¿Queda alguien de la lista cuya última marca no sea una salida?
  IF EXISTS (
    SELECT 1
    FROM (SELECT DISTINCT dni_number FROM public.scanned_records WHERE scan_list_id = v_lista.id) p
    LEFT JOIN LATERAL (
      SELECT m.tipo
      FROM public.movimientos m
      WHERE m.scan_list_id = v_lista.id AND m.dni_number = p.dni_number
      ORDER BY m.created_at DESC, m.id DESC
      LIMIT 1
    ) u ON true
    WHERE u.tipo IS DISTINCT FROM 'salida'
  ) THEN
    RETURN NEW;
  END IF;

  UPDATE public.scan_lists
  SET closed_at = coalesce(closed_at, now()),
      estadia_fin_at = now()
  WHERE id = v_lista.id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS movimientos_cierre_lista ON public.movimientos;
CREATE TRIGGER movimientos_cierre_lista
AFTER INSERT ON public.movimientos
FOR EACH ROW EXECUTE FUNCTION public.cerrar_lista_si_salieron();
