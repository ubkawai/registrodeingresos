-- Un descanso por semana.
-- Si en esa semana (lunes a domingo) el trabajador ya tuvo un día programado
-- como Descanso en el que no trabajó, al marcar entrada en otro día de
-- descanso ya no se pregunta cómo se toma: cuenta directamente como horas
-- extras (no hay descanso que cambiar). Vale para el marcador y para la
-- marca manual.

-- ¿Ya descansó esa semana? Un día anterior de la misma semana programado
-- como Descanso y sin entrada válida.
CREATE OR REPLACE FUNCTION public.descanso_semanal_tomado(p_dni TEXT, p_t TIMESTAMPTZ)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  WITH d AS (SELECT (p_t AT TIME ZONE 'America/Lima')::date AS hoy)
  SELECT EXISTS (
    SELECT 1
    FROM public.programacion_turnos p, d
    WHERE p.dni = p_dni
      AND p.turno_id IS NULL
      AND p.fecha >= date_trunc('week', d.hoy)::date
      AND p.fecha < d.hoy
      AND NOT EXISTS (
        SELECT 1
        FROM public.jornadas j
        JOIN public.marcas m ON m.jornada_id = j.id AND m.tipo = 'entrada' AND m.anulada_at IS NULL
        WHERE j.dni = p_dni AND j.fecha = p.fecha
      )
  );
$$;
REVOKE EXECUTE ON FUNCTION public.descanso_semanal_tomado(TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

-- 'horas_extras' si es su día de descanso pero ya descansó esa semana;
-- NULL en otro caso (no es descanso, o hay que preguntar).
CREATE OR REPLACE FUNCTION public.descanso_automatico(p_dni TEXT, p_t TIMESTAMPTZ)
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT CASE WHEN public.dia_de_descanso(p_dni, p_t)
                   AND public.descanso_semanal_tomado(p_dni, p_t)
              THEN 'horas_extras' END;
$$;
REVOKE EXECUTE ON FUNCTION public.descanso_automatico(TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

-- Para la pantalla de marca manual: 'preguntar', 'horas_extras' (ya descansó
-- esa semana) o NULL (no es su día de descanso).
DROP FUNCTION IF EXISTS public.es_dia_de_descanso(TEXT, TIMESTAMPTZ);

CREATE OR REPLACE FUNCTION public.consultar_descanso(p_dni TEXT, p_t TIMESTAMPTZ)
RETURNS TEXT
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.es_rrhh() THEN
    RAISE EXCEPTION 'Solo RR.HH. o el administrador' USING ERRCODE = '42501';
  END IF;
  IF NOT public.dia_de_descanso(p_dni, p_t) THEN
    RETURN NULL;
  END IF;
  RETURN coalesce(public.descanso_automatico(p_dni, p_t), 'preguntar');
END;
$$;
REVOKE EXECUTE ON FUNCTION public.consultar_descanso(TEXT, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consultar_descanso(TEXT, TIMESTAMPTZ) TO authenticated;

-- ================== marcar_asistencia ==================
CREATE OR REPLACE FUNCTION public.marcar_asistencia(
  p_dni TEXT,
  p_tipo TEXT DEFAULT NULL,
  p_descanso TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_ahora TIMESTAMPTZ := now();
  v_trab public.trabajadores%ROWTYPE;
  v_ultima public.marcas%ROWTYPE;
  v_jornada public.jornadas%ROWTYPE;
  v_marca public.marcas%ROWTYPE;
  v_tipo TEXT;
  v_opciones TEXT[];
  v_sugerida TEXT;
  v_descanso TEXT;
BEGIN
  IF coalesce(public.tiene_rol('admin', 'rrhh', 'kiosko'), false) IS NOT TRUE THEN
    RAISE EXCEPTION 'Esta cuenta no puede registrar asistencia' USING ERRCODE = '42501';
  END IF;

  IF p_dni IS NULL OR p_dni !~ '^[0-9]{8}$' THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'dni_invalido', 'dni', p_dni);
  END IF;

  SELECT * INTO v_trab FROM public.trabajadores WHERE dni = p_dni;
  IF v_trab.dni IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'no_registrado', 'dni', p_dni);
  END IF;
  IF NOT v_trab.activo THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'inactivo', 'dni', p_dni,
                              'nombre', v_trab.nombre_completo);
  END IF;

  -- Dos equipos leyendo el mismo DNI a la vez no crean dos marcas
  PERFORM pg_advisory_xact_lock(hashtext('marca:' || p_dni));

  SELECT * INTO v_ultima
  FROM public.marcas
  WHERE dni = p_dni AND anulada_at IS NULL
  ORDER BY marcado_at DESC
  LIMIT 1;

  -- Doble lectura: se ignora si marcó hace menos de 2 minutos
  IF v_ultima.id IS NOT NULL AND v_ahora - v_ultima.marcado_at < interval '2 minutes' THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'reciente', 'dni', p_dni,
                              'nombre', v_trab.nombre_completo, 'tipo', v_ultima.tipo,
                              'marcado_at', v_ultima.marcado_at);
  END IF;

  -- ¿Tiene una jornada abierta? Si olvidó marcar la salida, la jornada se
  -- da por abandonada 6 h después del fin del turno (16 h sin turno, y nunca
  -- más de 20 h desde la entrada) y la siguiente lectura es una nueva entrada.
  IF v_ultima.id IS NOT NULL AND v_ultima.tipo <> 'salida' THEN
    SELECT * INTO v_jornada FROM public.jornadas WHERE id = v_ultima.jornada_id;
    IF v_ahora > least(coalesce(v_jornada.programada_fin + interval '6 hours',
                                v_jornada.entrada_at + interval '16 hours'),
                       v_jornada.entrada_at + interval '20 hours') THEN
      v_jornada := NULL;
    END IF;
  END IF;

  IF v_jornada.id IS NULL THEN
    v_tipo := 'entrada';
  ELSIF v_ultima.tipo = 'inicio_refrigerio' THEN
    v_tipo := 'fin_refrigerio';
  ELSIF (v_jornada.turno_id IS NOT NULL AND v_jornada.refrigerio_min = 0) OR EXISTS (
    SELECT 1 FROM public.marcas
    WHERE jornada_id = v_jornada.id AND anulada_at IS NULL AND tipo = 'fin_refrigerio'
  ) THEN
    v_tipo := 'salida';
  ELSE
    v_opciones := ARRAY['inicio_refrigerio', 'salida'];
    v_sugerida := CASE
      WHEN v_jornada.programada_fin IS NULL
           OR v_ahora >= v_jornada.programada_fin - interval '1 hour' THEN 'salida'
      ELSE 'inicio_refrigerio' END;

    IF p_tipo IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'elegir', 'dni', p_dni,
                                'nombre', v_trab.nombre_completo,
                                'opciones', to_jsonb(v_opciones), 'sugerida', v_sugerida);
    END IF;
    IF NOT (p_tipo = ANY (v_opciones)) THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'tipo_invalido', 'dni', p_dni);
    END IF;
    v_tipo := p_tipo;
  END IF;

  IF p_tipo IS NOT NULL AND p_tipo <> v_tipo THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'tipo_invalido', 'dni', p_dni);
  END IF;

  IF v_tipo = 'entrada' THEN
    -- Entrada en su día de descanso: se pregunta cómo se toma
    -- Si esa semana ya descansó, no se pregunta: cuenta como horas extras
    v_descanso := public.descanso_automatico(p_dni, v_ahora);
    IF v_descanso IS NULL AND public.dia_de_descanso(p_dni, v_ahora) THEN
      IF p_descanso IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'descanso', 'dni', p_dni,
                                  'nombre', v_trab.nombre_completo,
                                  'opciones', '["horas_extras", "cambio_descanso"]'::jsonb,
                                  'sugerida', 'horas_extras');
      END IF;
      IF p_descanso NOT IN ('horas_extras', 'cambio_descanso') THEN
        RETURN jsonb_build_object('ok', false, 'motivo', 'tipo_invalido', 'dni', p_dni);
      END IF;
      v_descanso := p_descanso;
    END IF;
    v_jornada := public.crear_jornada(p_dni, v_ahora, v_descanso);
  END IF;

  INSERT INTO public.marcas (jornada_id, dni, tipo, marcado_at, origen, registrado_por)
  VALUES (v_jornada.id, p_dni, v_tipo, v_ahora, 'lector', auth.uid())
  RETURNING * INTO v_marca;

  RETURN public.resumen_marca(v_marca);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.marcar_asistencia(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marcar_asistencia(TEXT, TEXT, TEXT) TO authenticated;

-- ================== registrar_marca_manual ==================
CREATE OR REPLACE FUNCTION public.registrar_marca_manual(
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
    -- Si esa semana ya descansó, no se pregunta: cuenta como horas extras
    v_descanso := public.descanso_automatico(p_dni, p_marcado_at);
    IF v_descanso IS NULL AND public.dia_de_descanso(p_dni, p_marcado_at) THEN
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
