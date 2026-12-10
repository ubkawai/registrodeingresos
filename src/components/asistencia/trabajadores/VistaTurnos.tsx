import { Clock, FileUp, Loader2, Repeat, TriangleAlert, UserPlus, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { hhmm, turnoHorario, type Trabajador } from "@/lib/asistencia";
import { AccionesTrabajador, AvatarTrabajador, Buscador, EtiquetaResponsable, mensajeVacio, type VistaTrabajadoresProps } from "./comun";

// Opción 2: el personal agrupado por turno, en el orden del día. Primero
// los que no tienen turno (no aparecerán como "sin marcar" en Hoy), al
// final los rotativos y los cesados.

type Grupo = {
  key: string;
  titulo: string;
  sub?: string;
  icono: React.ReactNode;
  tono: string;
  personas: Trabajador[];
  vacio?: string;
};

export const VistaTurnos = (p: VistaTrabajadoresProps) => {
  const activos = p.filtrados.filter((w) => w.activo);
  const turnosOrden = [...p.turnos]
    .filter((t) => t.activo || activos.some((w) => w.turno_id === t.id))
    .sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio));

  const todos: Grupo[] = [
    {
      key: "sin",
      titulo: "Sin turno asignado",
      sub: "No se controla su tardanza ni aparecen como pendientes en Hoy",
      icono: <TriangleAlert className="h-4 w-4" />,
      tono: "text-[hsl(38_90%_30%)] dark:text-warning bg-warning/15",
      personas: activos.filter((w) => !w.horario_mensual && !w.turno_id),
    },
    ...turnosOrden.map((t) => ({
      key: t.id,
      titulo: t.nombre,
      sub: turnoHorario(t),
      icono: <span className="text-xs font-bold tabular-nums">{hhmm(t.hora_inicio).slice(0, 2)}</span>,
      tono: "text-primary bg-primary/10",
      personas: activos.filter((w) => !w.horario_mensual && w.turno_id === t.id),
      vacio: "Nadie asignado a este turno",
    })),
    {
      key: "rot",
      titulo: "Rotativos",
      sub: "Siguen el horario mensual",
      icono: <Repeat className="h-4 w-4" />,
      tono: "text-accent bg-accent/10",
      personas: activos.filter((w) => w.horario_mensual),
    },
    ...(p.verInactivos
      ? [
          {
            key: "ces",
            titulo: "Cesados",
            sub: "No pueden marcar asistencia",
            icono: <UserX className="h-4 w-4" />,
            tono: "text-muted-foreground bg-muted",
            personas: p.filtrados.filter((w) => !w.activo),
          },
        ]
      : []),
  ];
  const grupos = todos.filter((g) => g.personas.length > 0 || (g.vacio && !p.buscar));

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-sign text-4xl font-bold leading-none">Trabajadores</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            <b className="font-semibold text-foreground tabular-nums">{p.lista.filter((w) => w.activo).length}</b>{" "}
            activos, organizados por turno. Solo ellos pueden marcar asistencia.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={p.onImportar} disabled={p.leyendo}>
            {p.leyendo ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileUp className="mr-2 h-4 w-4" />}
            Importar Excel
          </Button>
          <Button onClick={p.onAgregar}>
            <UserPlus className="mr-2 h-4 w-4" />
            Agregar
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <Buscador buscar={p.buscar} setBuscar={p.setBuscar} className="max-w-md" />
        <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
          <input
            type="checkbox"
            className="h-4 w-4 accent-[hsl(var(--primary))]"
            checked={p.verInactivos}
            onChange={(e) => p.setVerInactivos(e.target.checked)}
          />
          Mostrar cesados
        </label>
        <div className="sm:ml-auto">{p.selectorVista}</div>
      </div>

      {p.loading ? (
        <div className="space-y-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      ) : grupos.every((g) => g.personas.length === 0) ? (
        <p className="rounded-lg border border-dashed py-14 text-center text-sm text-muted-foreground">
          {mensajeVacio(p.lista)}
        </p>
      ) : (
        <div className="space-y-6">
          {grupos.map((g) => (
            <section key={g.key} aria-labelledby={`g-${g.key}`}>
              <div className="mb-2 flex items-center gap-3">
                <span className={cn("flex h-8 w-8 items-center justify-center rounded-md", g.tono)} aria-hidden>
                  {g.icono}
                </span>
                <div className="min-w-0">
                  <h2 id={`g-${g.key}`} className="font-semibold leading-tight">
                    {g.titulo}{" "}
                    <span className="font-normal tabular-nums text-muted-foreground">· {g.personas.length}</span>
                  </h2>
                  {g.sub && (
                    <p className="flex items-center gap-1 text-xs tabular-nums text-muted-foreground">
                      {g.key !== "sin" && g.key !== "rot" && g.key !== "ces" && <Clock className="h-3 w-3" />}
                      {g.sub}
                    </p>
                  )}
                </div>
              </div>
              {g.personas.length === 0 ? (
                <p className="rounded-lg border border-dashed px-4 py-4 text-sm text-muted-foreground">{g.vacio}</p>
              ) : (
                <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {g.personas.map((w) => (
                    <li
                      key={w.dni}
                      className={cn(
                        "flex items-center gap-3 rounded-lg border bg-card px-3 py-2.5",
                        w.es_responsable && "border-primary/40",
                        !w.activo && "opacity-60"
                      )}
                    >
                      <AvatarTrabajador w={w} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{w.nombre_completo}</p>
                        <EtiquetaResponsable w={w} className="mt-0.5" />
                        <p className="truncate text-xs text-muted-foreground">
                          <span className="dni tabular-nums">{w.dni}</span>
                          {w.cargo && ` · ${w.cargo}`}
                        </p>
                      </div>
                      <AccionesTrabajador
                        w={w}
                        onEditar={p.onEditar}
                        onToggleActivo={p.onToggleActivo}
                        onEliminar={p.onEliminar}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
