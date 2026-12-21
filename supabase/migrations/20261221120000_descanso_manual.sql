-- Día de descanso trabajado registrado a mano.
-- En el marcador el trabajador elige "horas extras" o "cambio de descanso",
-- pero una entrada manual en su día de descanso quedaba como "Descanso" sin
-- elegir, y luego no se podía corregir. Ahora:
--  1. registrar_marca_manual recibe p_descanso y exige elegirlo si ese día es
--     su descanso.
--  2. es_dia_de_descanso permite a la pantalla saber si debe preguntarlo.
--  3. cambiar_descanso_trabajado también acepta los registros "Descanso" que
--     quedaron sin elegir.

-- ================== ¿Es su día de descanso? ==================
CREATE OR REPLACE FUNCTION public.es_dia_de_descanso(p_dni TEXT, p_t TIMESTAMPTZ)
RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.es_rrhh() THEN
    RAISE EXCEPTION 'Solo RR.HH. o el administrador' USING ERRCODE = '42501';
  END IF;
  RETURN public.dia_de_descanso(p_dni, p_t);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.es_dia_de_descanso(TEXT, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.es_dia_de_descanso(TEXT, TIMESTAMPTZ) TO authenticated;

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

-- ================== registrar_marca_manual ==================
-- Nuevo parámetro p_descanso: cómo se toma el día si la entrada cae en su
-- día de descanso.
DROP FUNCTION public.registrar_marca_manual(TEXT, TEXT, TIMESTAMPTZ, TEXT);

CREATE FUNCTION public.registrar_marca_manual(
  p_dni TEXT, p_tipo TEXT, p_marcado_at TIMESTAMPTZ, p_motivo TEXT, p_descanso TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_jornada public.jornadas%ROWTYPE;
  v_marca public.marcas%ROWTYPE;
  v_otra TIMESTAMPTZ;
  v_descanso TEXT;
BEGIN
  IF NOT public.es_rrhh() THEN
    RAISE EXCEPTION 'Solo RR.HH. o el administrador pueden corregir marcas' USING ERRCODE = '42501';
  END IF;
  IF length(trim(coalesce(p_motivo, ''))) < 5 THEN
    RAISE EXCEPTION 'Indica el motivo de la corrección (mínimo 5 caracteres)';
  END IF;
  IF p_tipo NOT IN ('entrada', 'inicio_refrigerio', 'fin_refrigerio', 'salida') THEN
    RAISE EXCEPTION 'Tipo de marca no válido';
  END IF;
  IF p_marcado_at IS NULL OR p_marcado_at > now() THEN
    RAISE EXCEPTION 'La hora de la marca no puede ser futura';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.trabajadores WHERE dni = p_dni) THEN
    RAISE EXCEPTION 'El DNI % no está registrado como trabajador', p_dni;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('marca:' || p_dni));

  IF p_tipo = 'entrada' THEN
    -- Entrada en su día de descanso: hay que elegir cómo se toma
    IF public.dia_de_descanso(p_dni, p_marcado_at) THEN
      IF p_descanso IS NULL OR p_descanso NOT IN ('horas_extras', 'cambio_descanso') THEN
        RAISE EXCEPTION 'Ese día es su descanso: elige si se toma como horas extras o como cambio de día de descanso';
      END IF;
      v_descanso := p_descanso;
    END IF;

    v_jornada := public.crear_jornada(p_dni, p_marcado_at, v_descanso);

    -- ¿Esa jornada ya tiene su entrada? (El error deshace lo anterior.)
    -- Sí se permite volver a entrar después de una salida.
    SELECT e.marcado_at INTO v_otra
    FROM public.jornadas j
    JOIN public.marcas e ON e.jornada_id = j.id AND e.tipo = 'entrada' AND e.anulada_at IS NULL
    WHERE j.dni = p_dni
      AND j.id <> v_jornada.id
      AND (j.fecha = v_jornada.fecha
           OR (e.marcado_at > p_marcado_at AND e.marcado_at < p_marcado_at + interval '16 hours'))
      AND NOT (j.reingreso AND e.marcado_at > p_marcado_at)
      AND NOT EXISTS (
        SELECT 1 FROM public.marcas s
        WHERE s.jornada_id = j.id AND s.tipo = 'salida' AND s.anulada_at IS NULL
          AND s.marcado_at <= p_marcado_at
      )
    ORDER BY e.marcado_at
    LIMIT 1;

    IF v_otra IS NOT NULL THEN
      RAISE EXCEPTION 'Ya tiene una entrada el %. Si esa hora está equivocada, anúlala en Reportes y vuelve a registrar la correcta: quedará en el mismo registro.',
        to_char(v_otra AT TIME ZONE 'America/Lima', 'DD/MM "a las" HH24:MI');
    END IF;
  ELSE
    -- La jornada que empezó antes de esa hora
    SELECT j.* INTO v_jornada
    FROM public.jornadas j
    WHERE j.dni = p_dni
      AND j.entrada_at <= p_marcado_at
      AND p_marcado_at <= coalesce(j.programada_fin + interval '12 hours',
                                   j.entrada_at + interval '24 hours')
    ORDER BY j.entrada_at DESC
    LIMIT 1;

    IF v_jornada.id IS NULL THEN
      SELECT e.marcado_at INTO v_otra
      FROM public.marcas e
      WHERE e.dni = p_dni AND e.tipo = 'entrada' AND e.anulada_at IS NULL
        AND e.marcado_at > p_marcado_at AND e.marcado_at < p_marcado_at + interval '16 hours'
      ORDER BY e.marcado_at
      LIMIT 1;
      IF v_otra IS NOT NULL THEN
        RAISE EXCEPTION 'Su entrada figura el %, después de esa hora. Anula esa entrada, registra la hora real de ingreso y luego esta marca: todo queda en el mismo registro.',
          to_char(v_otra AT TIME ZONE 'America/Lima', 'DD/MM "a las" HH24:MI');
      END IF;
      RAISE EXCEPTION 'No marcó entrada ese día. Registra primero la entrada y luego esta marca: las dos quedan en el mismo registro.';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.marcas
      WHERE jornada_id = v_jornada.id AND tipo = p_tipo AND anulada_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Esa jornada ya tiene esa marca. Anúlala antes de registrar otra.';
    END IF;
  END IF;

  INSERT INTO public.marcas (jornada_id, dni, tipo, marcado_at, origen, motivo, registrado_por)
  VALUES (v_jornada.id, p_dni, p_tipo, p_marcado_at, 'manual', trim(p_motivo), auth.uid())
  RETURNING * INTO v_marca;

  RETURN public.resumen_marca(v_marca);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.registrar_marca_manual(TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_marca_manual(TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT) TO authenticated;
