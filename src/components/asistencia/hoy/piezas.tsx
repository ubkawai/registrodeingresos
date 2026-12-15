import { AlertTriangle } from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { hhmm } from "@/lib/asistencia";
import { Iniciales, type GruposHoy } from "./comun";

// Piezas de la pantalla Hoy: recuadro con lista, fila de persona y
// el aviso "Requieren atención".

export const Bloque = ({
  titulo,
  punto,
  cantidad,
  vacio,
  className,
  children,
}: {
  titulo: string;
  punto: string;
  cantidad: number;
  vacio: string;
  className?: string;
  children: React.ReactNode;
}) => (
  <section className={cn("min-w-0 rounded-lg border bg-card", className)}>
    <div className="flex items-center gap-2 border-b px-4 py-3">
      <span className={cn("h-2.5 w-2.5 rounded-full", punto)} aria-hidden />
      <h2 className="font-semibold">{titulo}</h2>
      <span className="ml-auto text-sm tabular-nums text-muted-foreground">{cantidad}</span>
    </div>
    {cantidad === 0 ? (
      <p className="px-4 py-10 text-center text-sm text-muted-foreground">{vacio}</p>
    ) : (
      <ul className="max-h-[440px] divide-y overflow-y-auto">{children}</ul>
    )}
  </section>
);

const TONO_ETIQUETA = {
  destructive: "bg-destructive/10 text-destructive",
  warning: "bg-warning/15 text-[hsl(38_90%_30%)] dark:text-warning",
  accent: "bg-accent/10 text-accent",
} as const;

export const Persona = ({
  nombre,
  detalle,
  etiqueta,
  derecha,
  avance,
  tonoAvance = "bg-success",
}: {
  nombre: string;
  detalle: string;
  etiqueta?: { texto: string; tono: keyof typeof TONO_ETIQUETA };
  derecha?: string;
  avance?: number | null;
  tonoAvance?: string;
}) => (
  <li className="flex items-center gap-3 px-4 py-3">
    <Iniciales nombre={nombre} />
    <div className="min-w-0 flex-1">
      <div className="flex items-center gap-2">
        <p className="truncate font-medium">{nombre}</p>
        {etiqueta && (
          <span
            className={cn(
              "shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold",
              TONO_ETIQUETA[etiqueta.tono]
            )}
          >
            {etiqueta.texto}
          </span>
        )}
      </div>
      <p className="truncate text-sm text-muted-foreground">{detalle}</p>
      {avance != null && (
        <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-muted">
          <div
            className={cn("h-full rounded-full transition-[width] duration-500 ease-out", tonoAvance)}
            style={{ width: `${Math.min(100, Math.max(2, avance * 100))}%` }}
          />
        </div>
      )}
    </div>
    {derecha && (
      <span className="shrink-0 self-start pt-0.5 text-sm font-medium tabular-nums">{derecha}</span>
    )}
  </li>
);


// "Requieren atención": quienes no marcaron entrada y quienes olvidaron la salida
export const RequierenAtencion = ({
  pendientes,
  sinSalida,
}: Pick<GruposHoy, "pendientes" | "sinSalida">) => {
  const atencion = pendientes.length + sinSalida.length;
  if (atencion === 0) return null;
  return (
    <section className="rounded-lg border border-destructive/30 bg-destructive/[0.04]">
      <div className="flex items-center gap-2 px-4 py-3">
        <AlertTriangle className="h-4 w-4 text-destructive" />
        <h2 className="font-semibold">Requieren atención</h2>
        <span className="ml-auto rounded-full bg-destructive px-2 py-0.5 text-xs font-semibold tabular-nums text-destructive-foreground">
          {atencion}
        </span>
      </div>
      <ul className="divide-y divide-destructive/15 border-t border-destructive/15">
        {pendientes.map(({ w, t }) => (
          <Persona
            key={w.dni}
            nombre={w.nombre_completo}
            detalle={`${t!.nombre} · empezó ${hhmm(t!.hora_inicio)}${w.cargo ? ` · ${w.cargo}` : ""}`}
            etiqueta={{ texto: "Sin marca de entrada", tono: "destructive" }}
          />
        ))}
        {sinSalida.map((j) => (
          <Persona
            key={j.id}
            nombre={j.trabajadores?.nombre_completo ?? j.dni}
            detalle={`${j.turno_nombre ?? "Sin turno"} · entró ${format(new Date(j.entrada_at), "dd/MM HH:mm")}`}
            etiqueta={{ texto: "Olvidó marcar salida", tono: "warning" }}
          />
        ))}
      </ul>
      <p className="border-t border-destructive/15 px-4 py-2 text-xs text-muted-foreground">
        {sinSalida.length > 0 && "Corrige las salidas en Reportes, agregando la marca con su motivo. "}
        {pendientes.length > 0 &&
          "“Sin marca de entrada” es solo un aviso: no se registró nada, por eso no sale en Reportes. Si vino, agrega su entrada con Marca manual. En turnos fijos aparecen también quienes descansan hoy; los rotativos siguen el horario mensual."}
      </p>
    </section>
  );
};
