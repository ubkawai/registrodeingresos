import { useState } from "react";
import { FileUp, Loader2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { turnoHorario, type Trabajador } from "@/lib/asistencia";
import { AccionesTrabajador, AvatarTrabajador, Buscador, EtiquetaResponsable, mensajeVacio, type VistaTrabajadoresProps } from "./comun";

// Opción 1: tabla de datos con filtros rápidos que a la vez son el resumen
// (cuántos activos, sin turno, rotativos y cesados).

type Filtro = "activos" | "sin-turno" | "rotativos" | "inactivos";

const sinTurno = (w: Trabajador) => !w.horario_mensual && !w.turno_id;

export const VistaTabla = (p: VistaTrabajadoresProps) => {
  const [filtro, setFiltro] = useState<Filtro>(p.verInactivos ? "inactivos" : "activos");

  const activos = p.lista.filter((w) => w.activo);
  const chips: { id: Filtro; label: string; n: number; tono?: string }[] = [
    { id: "activos", label: "Activos", n: activos.length },
    { id: "sin-turno", label: "Sin turno", n: activos.filter(sinTurno).length, tono: "text-warning" },
    { id: "rotativos", label: "Rotativos", n: activos.filter((w) => w.horario_mensual).length },
    { id: "inactivos", label: "Cesados", n: p.lista.length - activos.length },
  ];

  const elegir = (f: Filtro) => {
    setFiltro(f);
    p.setVerInactivos(f === "inactivos");
  };

  const filas = p.filtrados.filter((w) =>
    filtro === "inactivos"
      ? !w.activo
      : filtro === "sin-turno"
        ? w.activo && sinTurno(w)
        : filtro === "rotativos"
          ? w.activo && w.horario_mensual
          : w.activo
  );

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-sign text-4xl font-bold leading-none">Trabajadores</h1>
          <p className="mt-2 text-sm text-muted-foreground">Solo los DNI registrados aquí pueden marcar asistencia.</p>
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

      <div className="overflow-hidden rounded-lg border bg-card">
        {/* Barra de herramientas: filtros + búsqueda */}
        <div className="flex flex-wrap items-center gap-3 border-b p-3">
          <div role="tablist" aria-label="Filtrar trabajadores" className="flex flex-wrap gap-1 rounded-md bg-muted p-1">
            {chips.map((c) => (
              <button
                key={c.id}
                role="tab"
                aria-selected={filtro === c.id}
                onClick={() => elegir(c.id)}
                className={cn(
                  "flex items-center gap-2 rounded px-3 py-1.5 text-sm font-medium transition-colors",
                  filtro === c.id
                    ? "bg-card text-foreground shadow-[0_1px_2px_hsl(var(--foreground)/0.1)]"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {c.label}
                <span className={cn("tabular-nums", c.n > 0 && c.tono)}>{c.n}</span>
              </button>
            ))}
          </div>
          <Buscador buscar={p.buscar} setBuscar={p.setBuscar} />
          {p.selectorVista}
        </div>

        {p.loading ? (
          <div className="divide-y">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-3">
                <div className="h-9 w-9 animate-pulse rounded-full bg-muted" />
                <div className="h-4 w-56 animate-pulse rounded bg-muted" />
              </div>
            ))}
          </div>
        ) : filas.length === 0 ? (
          <p className="py-14 text-center text-sm text-muted-foreground">
            {filtro === "sin-turno" && p.lista.length > 0
              ? "Todos los trabajadores activos tienen turno asignado."
              : mensajeVacio(p.lista)}
          </p>
        ) : (
          <div className="max-h-[640px] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-card text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr className="border-b">
                  <th className="px-4 py-2.5 font-medium">Trabajador</th>
                  <th className="hidden px-4 py-2.5 font-medium md:table-cell">Cargo · Área</th>
                  <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Turno</th>
                  <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Estado</th>
                  <th className="w-12 px-2 py-2.5">
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filas.map((w) => {
                  const t = w.turno_id ? p.turnoPorId.get(w.turno_id) : undefined;
                  return (
                    <tr key={w.dni} className={cn("transition-colors hover:bg-muted/40", !w.activo && "opacity-60")}>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-3">
                          <AvatarTrabajador w={w} />
                          <div className="min-w-0">
                            <p className="flex items-center gap-2">
                              <span className="truncate font-medium">{w.nombre_completo}</span>
                              <EtiquetaResponsable w={w} />
                            </p>
                            <p className="dni text-xs tabular-nums text-muted-foreground">{w.dni}</p>
                          </div>
                        </div>
                      </td>
                      <td className="hidden px-4 py-2.5 md:table-cell">
                        {w.cargo || w.area ? (
                          <>
                            <p>{w.cargo ?? "—"}</p>
                            <p className="text-xs text-muted-foreground">{w.area ?? ""}</p>
                          </>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="hidden px-4 py-2.5 sm:table-cell">
                        {w.horario_mensual ? (
                          <span className="rounded-full bg-accent/10 px-2 py-0.5 text-xs font-semibold text-accent">
                            Rotativo
                          </span>
                        ) : t ? (
                          <>
                            <p>{t.nombre}</p>
                            <p className="text-xs tabular-nums text-muted-foreground">{turnoHorario(t)}</p>
                          </>
                        ) : (
                          <span className="rounded-full bg-warning/15 px-2 py-0.5 text-xs font-semibold text-[hsl(38_90%_30%)] dark:text-warning">
                            Sin turno
                          </span>
                        )}
                      </td>
                      <td className="hidden px-4 py-2.5 lg:table-cell">
                        <span className="flex items-center gap-2">
                          <span className={cn("h-2 w-2 rounded-full", w.activo ? "bg-success" : "bg-muted-foreground")} />
                          {w.activo ? "Activo" : "Cesado"}
                        </span>
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        <AccionesTrabajador
                          w={w}
                          onEditar={p.onEditar}
                          onToggleActivo={p.onToggleActivo}
                          onEliminar={p.onEliminar}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!p.loading && filas.length > 0 && (
          <p className="border-t px-4 py-2 text-xs text-muted-foreground">
            {filas.length} de {p.lista.length} trabajadores
          </p>
        )}
      </div>
    </div>
  );
};
