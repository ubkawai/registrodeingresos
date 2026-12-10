import { FileUp, Loader2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { turnoHorario } from "@/lib/asistencia";
import { AccionesTrabajador, AvatarTrabajador, Buscador, EtiquetaResponsable, mensajeVacio, type VistaTrabajadoresProps } from "./comun";

// Opción 3: cada trabajador como su fotocheck. El DNI (lo que lee el
// lector) va grande; la franja de abajo dice su turno.

export const VistaFotocheck = (p: VistaTrabajadoresProps) => (
  <div className="space-y-6">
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

    <div className="flex flex-wrap items-center gap-3">
      <Buscador buscar={p.buscar} setBuscar={p.setBuscar} className="max-w-md" />
      <div role="radiogroup" aria-label="Qué trabajadores mostrar" className="flex rounded-md border bg-card p-0.5 text-sm">
        {[
          { v: false, label: "Activos" },
          { v: true, label: "Incluir cesados" },
        ].map((o) => (
          <button
            key={o.label}
            role="radio"
            aria-checked={p.verInactivos === o.v}
            onClick={() => p.setVerInactivos(o.v)}
            className={cn(
              "rounded px-3 py-1.5 font-medium transition-colors",
              p.verInactivos === o.v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
      {!p.loading && (
        <span className="text-sm tabular-nums text-muted-foreground sm:ml-auto">{p.filtrados.length} trabajadores</span>
      )}
      {p.selectorVista}
    </div>

    {p.loading ? (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-56 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
    ) : p.filtrados.length === 0 ? (
      <p className="rounded-xl border border-dashed py-14 text-center text-sm text-muted-foreground">
        {mensajeVacio(p.lista)}
      </p>
    ) : (
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {p.filtrados.map((w) => {
          const t = w.turno_id ? p.turnoPorId.get(w.turno_id) : undefined;
          const franja = !w.activo
            ? { txt: "Cesado", sub: "No puede marcar", cls: "bg-muted text-muted-foreground" }
            : w.horario_mensual
              ? { txt: "Rotativo", sub: "Horario mensual", cls: "bg-accent text-accent-foreground" }
              : t
                ? { txt: t.nombre, sub: turnoHorario(t), cls: "bg-primary text-primary-foreground" }
                : { txt: "Sin turno", sub: "Asígnale uno", cls: "bg-warning text-[hsl(38_90%_14%)]" };
          return (
            <li
              key={w.dni}
              className={cn(
                "group relative flex flex-col overflow-hidden rounded-xl border bg-card shadow-[0_1px_2px_hsl(var(--foreground)/0.05),0_4px_12px_-6px_hsl(var(--foreground)/0.12)] transition-shadow hover:shadow-[0_1px_2px_hsl(var(--foreground)/0.06),0_10px_24px_-10px_hsl(var(--foreground)/0.22)]",
                w.es_responsable && "border-primary/50",
                !w.activo && "opacity-70"
              )}
            >
              {/* ranura del fotocheck; la de los responsables va en pino */}
              <span
                className={cn("mx-auto mt-2.5 h-1.5 w-10 rounded-full", w.es_responsable ? "bg-primary" : "bg-muted")}
                aria-hidden
              />
              <div className="absolute right-1.5 top-1.5">
                <AccionesTrabajador
                  w={w}
                  onEditar={p.onEditar}
                  onToggleActivo={p.onToggleActivo}
                  onEliminar={p.onEliminar}
                />
              </div>

              <div className="flex flex-1 flex-col items-center px-4 pb-4 pt-3 text-center">
                <AvatarTrabajador w={w} className="font-sign h-16 w-16 text-2xl font-bold" />
                <p className="mt-3 line-clamp-2 font-semibold leading-snug text-balance">{w.nombre_completo}</p>
                <EtiquetaResponsable w={w} className="mt-1.5" />
                <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
                  {[w.cargo, w.area].filter(Boolean).join(" · ") || "Sin cargo"}
                </p>
                <p className="mt-auto pt-3">
                  <span className="sr-only">DNI </span>
                  <span className="dni font-mono text-lg font-semibold tracking-[0.12em] tabular-nums">{w.dni}</span>
                </p>
              </div>

              <div className={cn("flex items-baseline justify-between gap-2 px-4 py-2 text-sm", franja.cls)}>
                <span className="truncate font-semibold">{franja.txt}</span>
                <span className="shrink-0 text-xs tabular-nums opacity-85">{franja.sub}</span>
              </div>
            </li>
          );
        })}
      </ul>
    )}
  </div>
);
