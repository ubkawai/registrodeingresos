import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/client";
import { toast } from "sonner";
import { ChartGantt, LayoutDashboard } from "lucide-react";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { JORNADA_SELECT, estadoJornada, resumirJornada, type Jornada, type Trabajador, type Turno } from "@/lib/asistencia";
import type { GruposHoy } from "./hoy/comun";
import { VistaLinea } from "./hoy/VistaLinea";
import { VistaFusion } from "./hoy/VistaFusion";

// Formas de ver el día; cada usuario elige la suya (se recuerda)
const VISTAS = [
  { id: "fusion", nombre: "Fusión", icono: LayoutDashboard, Vista: VistaFusion },
  { id: "linea", nombre: "Línea de tiempo", icono: ChartGantt, Vista: VistaLinea },
] as const;
type VistaId = (typeof VISTAS)[number]["id"];
const CLAVE_VISTA = "hoy-diseno";

// Quién está dentro ahora, quién está en refrigerio, quién ya salió y a
// quién le empezó el turno sin haber marcado. Se actualiza con cada marca.

// Jornada sin salida que ya pasó su plazo (olvidó marcar la salida)
// (mismo criterio que marcar_asistencia en la BD)
const abandonada = (j: Jornada, ahora: Date) => {
  const entrada = new Date(j.entrada_at).getTime();
  const limite = Math.min(
    j.programada_fin
      ? new Date(j.programada_fin).getTime() + 6 * 3600_000
      : entrada + 16 * 3600_000,
    entrada + 20 * 3600_000
  );
  return ahora.getTime() > limite;
};

export const HoyEnVivo = ({ turnos }: { turnos: Turno[] }) => {
  const [jornadas, setJornadas] = useState<Jornada[]>([]);
  const [trabajadores, setTrabajadores] = useState<Trabajador[]>([]);
  // Turno programado hoy de quienes tienen horario mensual (null = descanso)
  const [programacionHoy, setProgramacionHoy] = useState<Map<string, string | null>>(new Map());
  const [loading, setLoading] = useState(true);
  const [ahora, setAhora] = useState(() => new Date());
  const reloadTimer = useRef<number | null>(null);
  const [vista, setVista] = useState<VistaId>(() => {
    const v = localStorage.getItem(CLAVE_VISTA);
    return VISTAS.some((x) => x.id === v) ? (v as VistaId) : "fusion";
  });
  const elegirVista = (v: VistaId) => {
    setVista(v);
    localStorage.setItem(CLAVE_VISTA, v);
  };

  const load = async () => {
    const desde = new Date(Date.now() - 40 * 3600_000).toISOString();
    const [j, t, p] = await Promise.all([
      supabase
        .from("jornadas")
        .select(JORNADA_SELECT)
        .gte("entrada_at", desde)
        .order("entrada_at", { ascending: false }),
      supabase.from("trabajadores").select("*").eq("activo", true),
      supabase
        .from("programacion_turnos")
        .select("dni, turno_id")
        .eq("fecha", format(new Date(), "yyyy-MM-dd")),
    ]);
    if (j.error) toast.error("No se pudo cargar la asistencia: " + j.error.message);
    else setJornadas((j.data ?? []) as unknown as Jornada[]);
    if (!t.error) setTrabajadores(t.data ?? []);
    if (!p.error) setProgramacionHoy(new Map((p.data ?? []).map((r) => [r.dni, r.turno_id])));
    setLoading(false);
  };

  useEffect(() => {
    load();
    const channel = supabase
      .channel("asistencia-hoy")
      .on("postgres_changes", { event: "*", schema: "public", table: "marcas" }, () => {
        // Varias marcas seguidas -> una sola recarga
        if (reloadTimer.current) window.clearTimeout(reloadTimer.current);
        reloadTimer.current = window.setTimeout(load, 400);
      })
      .subscribe();
    const tick = window.setInterval(() => setAhora(new Date()), 30_000);
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      supabase.removeChannel(channel);
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const hoy = format(ahora, "yyyy-MM-dd");

  const grupos = useMemo<GruposHoy>(() => {
    const dentro: Jornada[] = [];
    const refrigerio: Jornada[] = [];
    const salieron: Jornada[] = [];
    const sinSalida: Jornada[] = [];
    for (const j of jornadas) {
      const estado = estadoJornada(j);
      if (!estado) continue;
      if (estado === "salio") {
        if (j.fecha === hoy) salieron.push(j);
      } else if (abandonada(j, ahora)) {
        sinSalida.push(j);
      } else if (estado === "refrigerio") {
        refrigerio.push(j);
      } else {
        dentro.push(j);
      }
    }

    // Si se anularon todas sus marcas, es como si no hubiera marcado
    const conJornadaHoy = new Set(
      jornadas.filter((j) => j.fecha === hoy && estadoJornada(j)).map((j) => j.dni)
    );
    const turnoPorId = new Map(turnos.map((t) => [t.id, t]));
    const pendientes = trabajadores
      .map((w) => {
        const id = w.horario_mensual ? programacionHoy.get(w.dni) : w.turno_id;
        return { w, t: id ? turnoPorId.get(id) : undefined };
      })
      .filter(({ w, t }) => {
        if (!t || conJornadaHoy.has(w.dni)) return false;
        const inicio = new Date(`${hoy}T${t.hora_inicio}`);
        return ahora >= inicio;
      })
      .sort((a, b) => a.t!.hora_inicio.localeCompare(b.t!.hora_inicio));

    const tardanzas = jornadas
      .filter((j) => j.fecha === hoy && resumirJornada(j).tardanzaMin > 0)
      .sort((a, b) => resumirJornada(b).tardanzaMin - resumirJornada(a).tardanzaMin);

    return { dentro, refrigerio, salieron, sinSalida, pendientes, tardanzas };
  }, [jornadas, trabajadores, programacionHoy, turnos, ahora, hoy]);


  if (loading) return <Esqueleto />;

  const Vista = VISTAS.find((v) => v.id === vista)?.Vista ?? VistaFusion;
  return (
    <div className="space-y-6">
      <Vista
        grupos={grupos}
        ahora={ahora}
        onActualizar={load}
        selectorVista={
          <div role="radiogroup" aria-label="Ver como" className="flex shrink-0 items-center rounded-md border bg-card p-0.5">
            {VISTAS.map((v) => {
              const Icono = v.icono;
              const activa = vista === v.id;
              return (
                <button
                  key={v.id}
                  role="radio"
                  aria-checked={activa}
                  title={v.nombre}
                  onClick={() => elegirVista(v.id)}
                  className={cn(
                    "flex items-center gap-1.5 rounded px-2.5 py-1.5 text-sm font-medium transition-colors",
                    activa ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Icono className="h-4 w-4" />
                  <span className="max-sm:sr-only">{v.nombre}</span>
                </button>
              );
            })}
          </div>
        }
      />
    </div>
  );
};

// Mientras carga: la forma de la pantalla, sin girar nada en medio
const Esqueleto = () => (
  <div className="space-y-8" aria-busy="true" aria-label="Cargando asistencia">
    <div className="space-y-2">
      <div className="h-9 w-24 animate-pulse rounded bg-muted" />
      <div className="h-4 w-64 animate-pulse rounded bg-muted" />
    </div>
    <div className="space-y-3">
      <div className="h-3 w-full animate-pulse rounded-full bg-muted" />
      <div className="flex gap-8">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-9 w-28 animate-pulse rounded bg-muted" />
        ))}
      </div>
    </div>
    <div className="grid gap-6 lg:grid-cols-5">
      <div className="h-64 animate-pulse rounded-lg bg-muted lg:col-span-3" />
      <div className="h-64 animate-pulse rounded-lg bg-muted lg:col-span-2" />
    </div>
  </div>
);
