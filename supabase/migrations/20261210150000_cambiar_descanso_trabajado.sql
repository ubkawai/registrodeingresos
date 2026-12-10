-- Cambiar después cómo se toma un día de descanso trabajado.
-- En el marcador el trabajador elige "horas extras" o "cambio de descanso",
-- pero muchas veces no elige y a los 40 s queda "horas extras". RR.HH. o el
-- administrador pueden corregirlo desde Reportes, con motivo; queda
-- registrado quién y cuándo lo cambió.

ALTER TABLE public.jornadas
  ADD COLUMN IF NOT EXISTS descanso_cambiado_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS descanso_cambiado_por UUID REFERENCES auth.users,
  ADD COLUMN IF NOT EXISTS descanso_cambio_motivo TEXT;

-- Las jornadas siguen sin poder modificarse, salvo este cambio y solo
-- desde la función de abajo (que activa app.cambio_descanso).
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
     AND OLD.descanso_trabajado IS NOT NULL
     AND (NEW.id, NEW.dni, NEW.fecha, NEW.turno_id, NEW.refrigerio_min, NEW.tolerancia_min,
          NEW.entrada_at, NEW.created_at, NEW.reingreso)
         IS NOT DISTINCT FROM
         (OLD.id, OLD.dni, OLD.fecha, OLD.turno_id, OLD.refrigerio_min, OLD.tolerancia_min,
          OLD.entrada_at, OLD.created_at, OLD.reingreso)
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Las jornadas no se modifican';
END;
$$;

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
  IF v_j.descanso_trabajado IS NULL THEN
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
