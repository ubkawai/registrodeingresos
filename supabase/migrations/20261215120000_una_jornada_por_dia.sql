-- Correcciones de marcas sin registros repetidos y con la fecha correcta.
--  1. Si la entrada se anuló y se vuelve a registrar, se usa la misma jornada
--     (antes se creaba otra con la misma fecha).
--  2. Una entrada manual no puede duplicar una jornada que ya tiene entrada:
--     avisa cuál es para anularla primero.
--  3. Quien olvidó marcar en la mañana y marca recién en la noche queda con la
--     fecha de ese día (antes podía quedar con la del día siguiente).
-- No modifica los registros que ya existen.

-- ================== Fecha del turno ==================
-- El inicio más cercano, salvo que sea el de mañana y falten más de 4 h:
-- en ese caso corresponde al turno de hoy.
CREATE OR REPLACE FUNCTION public.inicio_turno_cercano(p_t TIMESTAMPTZ, p_inicio TIME)
RETURNS TIMESTAMPTZ
LANGUAGE sql STABLE SET search_path = public
AS $$
  SELECT s
  FROM (
    SELECT ((((p_t AT TIME ZONE 'America/Lima')::date + d) + p_inicio)
            AT TIME ZONE 'America/Lima') AS s
    FROM unnest(ARRAY[-1, 0, 1]) AS d
  ) x
  ORDER BY ((s AT TIME ZONE 'America/Lima')::date > (p_t AT TIME ZONE 'America/Lima')::date
            AND s - p_t > interval '4 hours'),
           abs(extract(epoch FROM s - p_t))
  LIMIT 1;
$$;

-- ================== Protección de jornadas ==================
-- Siguen sin poder modificarse, salvo el cambio de descanso (ya existente) y
-- volver a usar una jornada que se quedó sin entrada válida.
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

-- ================== crear_jornada ==================
CREATE OR REPLACE FUNCTION public.crear_jornada(p_dni TEXT, p_t TIMESTAMPTZ, p_descanso TEXT DEFAULT NULL)
RETURNS public.jornadas
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_hoy DATE := (p_t AT TIME ZONE 'America/Lima')::date;
  v_mensual BOOLEAN;
  v_turno_id UUID;
  v_turno public.turnos%ROWTYPE;
  v_tol INTEGER;
  v_inicio TIMESTAMPTZ;
  v_nombre TEXT;
  v_descanso TEXT;
  v_vacia public.jornadas%ROWTYPE;
  v_n public.jornadas%ROWTYPE;  -- valores de la jornada
  v_j public.jornadas%ROWTYPE;
BEGIN
  SELECT horario_mensual INTO v_mensual FROM public.trabajadores WHERE dni = p_dni;

  IF v_mensual THEN
    -- Turno programado a menos de 12 h, o el de hoy aunque haya empezado antes.
    -- El de mañana solo si faltan 4 h o menos, o si hoy no tiene turno.
    SELECT x.turno_id, x.s INTO v_turno_id, v_inicio
    FROM (
      SELECT p.turno_id, p.fecha, (p.fecha + t.hora_inicio) AT TIME ZONE 'America/Lima' AS s
      FROM public.programacion_turnos p JOIN public.turnos t ON t.id = p.turno_id
      WHERE p.dni = p_dni AND p.fecha BETWEEN v_hoy - 1 AND v_hoy + 1
    ) x
    WHERE abs(extract(epoch FROM x.s - p_t)) <= 12 * 3600
       OR (x.fecha = v_hoy AND x.s <= p_t)
    ORDER BY (x.fecha > v_hoy AND x.s - p_t > interval '4 hours'),
             abs(extract(epoch FROM x.s - p_t))
    LIMIT 1;

    IF v_turno_id IS NOT NULL THEN
      SELECT * INTO v_turno FROM public.turnos WHERE id = v_turno_id;
    ELSE
      v_nombre := CASE WHEN EXISTS (
        SELECT 1 FROM public.programacion_turnos
        WHERE dni = p_dni AND fecha = v_hoy AND turno_id IS NULL
      ) THEN 'Descanso' ELSE 'Sin programar' END;
    END IF;
  ELSE
    SELECT t.* INTO v_turno
    FROM public.trabajadores w JOIN public.turnos t ON t.id = w.turno_id
    WHERE w.dni = p_dni;

    IF v_turno.id IS NOT NULL THEN
      v_inicio := public.inicio_turno_cercano(p_t, v_turno.hora_inicio);
    END IF;
  END IF;

  SELECT tolerancia_min INTO v_tol FROM public.empleador LIMIT 1;

  v_n.fecha := (coalesce(v_inicio, p_t) AT TIME ZONE 'America/Lima')::date;

  -- ¿Quedó una jornada de ese día sin entrada válida (se anuló)? Se vuelve a
  -- usar, con sus marcas anuladas a la vista, en lugar de crear otra.
  SELECT j.* INTO v_vacia
  FROM public.jornadas j
  WHERE j.dni = p_dni
    AND NOT EXISTS (
      SELECT 1 FROM public.marcas m
      WHERE m.jornada_id = j.id AND m.anulada_at IS NULL
        AND (m.tipo = 'entrada' OR m.marcado_at <= p_t)
    )
    AND (
      j.fecha = v_n.fecha
      OR ((j.entrada_at AT TIME ZONE 'America/Lima')::date = v_hoy
          AND NOT EXISTS (
            SELECT 1 FROM public.marcas m WHERE m.jornada_id = j.id AND m.anulada_at IS NULL
          ))
    )
  ORDER BY (j.fecha = v_n.fecha) DESC, abs(extract(epoch FROM j.entrada_at - p_t))
  LIMIT 1
  FOR UPDATE;

  -- Al corregir la entrada de un descanso trabajado se conserva lo elegido
  v_descanso := coalesce(p_descanso, v_vacia.descanso_trabajado);

  IF v_nombre = 'Descanso' AND v_descanso IN ('horas_extras', 'cambio_descanso') THEN
    -- Día de descanso trabajado
    v_n.turno_nombre := CASE v_descanso WHEN 'horas_extras' THEN 'Descanso trabajado (horas extras)'
                                        ELSE 'Cambio de descanso (8 h)' END;
    v_n.programada_inicio := CASE WHEN v_descanso = 'cambio_descanso' THEN p_t END;
    v_n.programada_fin := CASE WHEN v_descanso = 'cambio_descanso' THEN p_t + interval '8 hours' END;
    v_n.refrigerio_min := 0;
    v_n.tolerancia_min := 0;
    v_n.reingreso := false;
    v_n.descanso_trabajado := v_descanso;

  -- ¿Es un reingreso? Solo para quien tiene turno. Lo es si entró en las
  -- últimas 16 h (con una entrada que no esté anulada) y además:
  --  - ese turno ya tiene su jornada (vuelve tras salir, ej. 19:00 en un
  --    turno de 08:00 a 17:00), o
  --  - la hora no es la de ningún turno (más de 3 h antes o después del inicio).
  ELSIF v_inicio IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.jornadas j
    WHERE j.dni = p_dni
      AND j.entrada_at > p_t - interval '16 hours'
      AND j.entrada_at < p_t
      AND (j.programada_inicio = v_inicio
           OR abs(extract(epoch FROM p_t - v_inicio)) > 3 * 3600)
      AND EXISTS (
        SELECT 1 FROM public.marcas m
        WHERE m.jornada_id = j.id AND m.tipo = 'entrada' AND m.anulada_at IS NULL
      )
  ) THEN
    -- Se guarda el turno (así la siguiente lectura es directamente la
    -- salida) pero sin horario ni refrigerio
    v_n.fecha := v_hoy;
    v_n.turno_id := v_turno.id;
    v_n.turno_nombre := 'Reingreso (horas extras)';
    v_n.refrigerio_min := 0;
    v_n.tolerancia_min := 0;
    v_n.reingreso := true;

  ELSE
    v_n.turno_id := v_turno.id;
    v_n.turno_nombre := coalesce(v_turno.nombre, v_nombre);
    v_n.programada_inicio := v_inicio;
    v_n.programada_fin := v_inicio + public.duracion_turno(v_turno.hora_inicio, v_turno.hora_fin);
    v_n.refrigerio_min := coalesce(v_turno.refrigerio_min, 0);
    v_n.tolerancia_min := coalesce(v_tol, 0);
    v_n.reingreso := false;
  END IF;

  IF v_vacia.id IS NOT NULL THEN
    PERFORM set_config('app.reusar_jornada', 'on', true);
    UPDATE public.jornadas SET
      fecha = v_n.fecha, turno_id = v_n.turno_id, turno_nombre = v_n.turno_nombre,
      programada_inicio = v_n.programada_inicio, programada_fin = v_n.programada_fin,
      refrigerio_min = v_n.refrigerio_min, tolerancia_min = v_n.tolerancia_min,
      entrada_at = p_t, reingreso = v_n.reingreso, descanso_trabajado = v_n.descanso_trabajado
    WHERE id = v_vacia.id
    RETURNING * INTO v_j;
    PERFORM set_config('app.reusar_jornada', '', true);
    RETURN v_j;
  END IF;

  INSERT INTO public.jornadas (
    dni, fecha, turno_id, turno_nombre, programada_inicio, programada_fin,
    refrigerio_min, tolerancia_min, entrada_at, reingreso, descanso_trabajado
  ) VALUES (
    p_dni, v_n.fecha, v_n.turno_id, v_n.turno_nombre, v_n.programada_inicio, v_n.programada_fin,
    v_n.refrigerio_min, v_n.tolerancia_min, p_t, v_n.reingreso, v_n.descanso_trabajado
  )
  RETURNING * INTO v_j;

  RETURN v_j;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.crear_jornada(TEXT, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon, authenticated;

-- ================== registrar_marca_manual ==================
CREATE OR REPLACE FUNCTION public.registrar_marca_manual(
  p_dni TEXT, p_tipo TEXT, p_marcado_at TIMESTAMPTZ, p_motivo TEXT
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_jornada public.jornadas%ROWTYPE;
  v_marca public.marcas%ROWTYPE;
  v_otra TIMESTAMPTZ;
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
    v_jornada := public.crear_jornada(p_dni, p_marcado_at);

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
REVOKE EXECUTE ON FUNCTION public.registrar_marca_manual(TEXT, TEXT, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_marca_manual(TEXT, TEXT, TIMESTAMPTZ, TEXT) TO authenticated;
