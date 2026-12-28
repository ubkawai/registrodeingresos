-- Autorización de horas extras.
-- El sobretiempo de cada jornada (quedarse después de la salida, reingreso o
-- descanso trabajado como horas extras) solo cuenta si RR.HH. o el
-- administrador lo aprueban. Mientras está pendiente o si se rechaza, la
-- jornada cuenta como máximo 8 horas. Queda registrado quién, cuándo y por qué.

ALTER TABLE public.jornadas
  ADD COLUMN IF NOT EXISTS horas_extras_estado TEXT
    CHECK (horas_extras_estado IN ('aprobado', 'rechazado')),  -- NULL = pendiente
  ADD COLUMN IF NOT EXISTS horas_extras_por UUID REFERENCES auth.users,
  ADD COLUMN IF NOT EXISTS horas_extras_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS horas_extras_motivo TEXT;

-- ================== Protección de jornadas ==================
-- Se agrega el cambio de la autorización (solo desde decidir_horas_extras).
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

  -- Autorización de horas extras: solo cambian sus cuatro columnas
  IF coalesce(current_setting('app.horas_extras', true), '') = 'on'
     AND (to_jsonb(NEW) - ARRAY['horas_extras_estado', 'horas_extras_por',
                                'horas_extras_at', 'horas_extras_motivo'])
         = (to_jsonb(OLD) - ARRAY['horas_extras_estado', 'horas_extras_por',
                                  'horas_extras_at', 'horas_extras_motivo'])
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Las jornadas no se modifican';
END;
$$;

-- ================== Aprobar o rechazar ==================
CREATE OR REPLACE FUNCTION public.decidir_horas_extras(
  p_jornada UUID,
  p_aprobar BOOLEAN,
  p_motivo TEXT DEFAULT NULL
)
RETURNS public.jornadas
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_j public.jornadas%ROWTYPE;
BEGIN
  IF NOT public.es_rrhh() THEN
    RAISE EXCEPTION 'Solo RR.HH. o el administrador pueden autorizar horas extras'
      USING ERRCODE = '42501';
  END IF;
  IF p_aprobar IS NULL THEN
    RAISE EXCEPTION 'Indica si se aprueba o se rechaza';
  END IF;
  IF NOT p_aprobar AND length(trim(coalesce(p_motivo, ''))) < 5 THEN
    RAISE EXCEPTION 'Indica el motivo del rechazo (mínimo 5 caracteres)';
  END IF;

  SELECT * INTO v_j FROM public.jornadas WHERE id = p_jornada FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La jornada no existe';
  END IF;

  PERFORM set_config('app.horas_extras', 'on', true);
  UPDATE public.jornadas SET
    horas_extras_estado = CASE WHEN p_aprobar THEN 'aprobado' ELSE 'rechazado' END,
    horas_extras_por = auth.uid(),
    horas_extras_at = now(),
    horas_extras_motivo = nullif(trim(coalesce(p_motivo, '')), '')
  WHERE id = p_jornada
  RETURNING * INTO v_j;
  PERFORM set_config('app.horas_extras', '', true);

  RETURN v_j;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.decidir_horas_extras(UUID, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decidir_horas_extras(UUID, BOOLEAN, TEXT) TO authenticated;
