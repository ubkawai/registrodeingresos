import type { Jornada, Trabajador, Turno } from "@/lib/asistencia";

// Datos ya agrupados que reciben todas las vistas de "Hoy"
export type GruposHoy = {
  dentro: Jornada[];
  refrigerio: Jornada[];
  salieron: Jornada[];
  sinSalida: Jornada[];
  pendientes: { w: Trabajador; t: Turno | undefined }[];
  /** Llegaron tarde hoy, de mayor a menor tardanza */
  tardanzas: Jornada[];
};

export type VistaHoyProps = {
  grupos: GruposHoy;
  ahora: Date;
  onActualizar: () => void;
  /** Selector "Ver como" (Fusión / Línea de tiempo) */
  selectorVista?: React.ReactNode;
};

export const minutosDesde = (iso: string, ahora: Date) =>
  (ahora.getTime() - new Date(iso).getTime()) / 60000;

export const nombreDe = (j: Jornada) => j.trabajadores?.nombre_completo ?? j.dni;

export const Iniciales = ({ nombre, className }: { nombre: string; className?: string }) => {
  const partes = nombre.trim().split(/\s+/);
  const ini = ((partes[0]?.[0] ?? "") + (partes[1]?.[0] ?? "")).toUpperCase() || "?";
  return (
    <span
      aria-hidden
      className={
        "flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-secondary-foreground " +
        (className ?? "")
      }
    >
      {ini}
    </span>
  );
};
