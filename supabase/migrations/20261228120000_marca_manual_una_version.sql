-- Corrección: dos versiones de registrar_marca_manual.
-- Si 20261221120000_descanso_manual.sql no se aplicó completa, quedó la
-- versión antigua de 4 argumentos junto a la nueva de 5 (p_descanso) y
-- Supabase no sabía cuál usar ("Could not choose the best candidate
-- function"). Se borra la antigua y se vuelven a aplicar las otras partes de
-- esa migración. Se puede ejecutar más de una vez.

DROP FUNCTION IF EXISTS public.registrar_marca_manual(TEXT, TEXT, TIMESTAMPTZ, TEXT);
DROP FUNCTION IF EXISTS public.es_dia_de_descanso(TEXT, TIMESTAMPTZ);

-- ================== Protección de jornadas ==================
-- El cambio de descanso ahora también vale para un registro "Descanso" sin
-- elegir (sin turno y sin descanso_trabajado).
CREATE OR REPLACE FUNCTION public.jornadas_proteger()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.entrada_at > now() - interval '5 years' THEN
      RAISE EXCEPTION 'Las jornadas se conservan 5 años y no se pueden borrar';
    END IF;
    RETURN OLD;
  END IF;

  IF coalesce(current_setting('app.cambio_descanso', true), '') = 'on'
     AND (OLD.descanso_trabajado IS NOT NULL
          OR (OLD.turno_id IS NULL AND OLD.turno_nombre = 'Descanso'))
     AND (NEW.id, NEW.dni, NEW.fecha, NEW.turno_id, NEW.entrada_at, NEW.created_at, NEW.reingreso)
         IS NOT DISTINCT FROM
         (OLD.id, OLD.dni, OLD.fecha, OLD.turno_id, OLD.entrada_at, OLD.created_at, OLD.reingreso)
  THEN
    RETURN NEW;
  END IF;

  IF coalesce(current_setting('app.reusar_jornada', true), '') = 'on'
     AND (NEW.id, NEW.dni, NEW.created_at) IS NOT DISTINCT FROM (OLD.id, OLD.dni, OLD.created_at)
     AND NOT EXISTS (
       SELECT 1 FROM public.marcas
       WHERE jornada_id = OLD.id AND tipo = 'entrada' AND anulada_at IS NULL
     )
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Las jornadas no se modifican';
END;
$$;

-- ================== cambiar_descanso_trabajado ==================
CREATE OR REPLACE FUNCTION public.cambiar_descanso_trabajado(
  p_jornada UUID,
  p_modo TEXT,
  p_motivo TEXT
)
RETURNS public.jornadas
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_j public.jornadas%ROWTYPE;
BEGIN
  IF NOT public.es_rrhh() THEN
    RAISE EXCEPTION 'Solo RR.HH. o el administrador pueden cambiar el día de descanso'
      USING ERRCODE = '42501';
  END IF;
  IF p_modo NOT IN ('horas_extras', 'cambio_descanso') THEN
    RAISE EXCEPTION 'Opción no válida';
  END IF;
  IF length(trim(coalesce(p_motivo, ''))) < 5 THEN
    RAISE EXCEPTION 'Indica el motivo del cambio (mínimo 5 caracteres)';
  END IF;

  SELECT * INTO v_j FROM public.jornadas WHERE id = p_jornada FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La jornada no existe';
  END IF;
  IF v_j.descanso_trabajado IS NULL
     AND NOT (v_j.turno_id IS NULL AND v_j.turno_nombre = 'Descanso') THEN
    RAISE EXCEPTION 'Esta jornada no es de un día de descanso';
  END IF;
  IF v_j.descanso_trabajado = p_modo THEN
    RETURN v_j;
  END IF;

  PERFORM set_config('app.cambio_descanso', 'on', true);

  -- Mismos valores que pone crear_jornada para cada opción
  UPDATE public.jornadas SET
    descanso_trabajado = p_modo,
    turno_nombre = CASE p_modo WHEN 'horas_extras' THEN 'Descanso trabajado (horas extras)'
                               ELSE 'Cambio de descanso (8 h)' END,
    programada_inicio = CASE WHEN p_modo = 'cambio_descanso' THEN entrada_at END,
    programada_fin = CASE WHEN p_modo = 'cambio_descanso' THEN entrada_at + interval '8 hours' END,
    refrigerio_min = 0,
    tolerancia_min = 0,
    descanso_cambiado_at = now(),
    descanso_cambiado_por = auth.uid(),
    descanso_cambio_motivo = trim(p_motivo)
  WHERE id = p_jornada
  RETURNING * INTO v_j;

  PERFORM set_config('app.cambio_descanso', '', true);
  RETURN v_j;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.cambiar_descanso_trabajado(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cambiar_descanso_trabajado(UUID, TEXT, TEXT) TO authenticated;

