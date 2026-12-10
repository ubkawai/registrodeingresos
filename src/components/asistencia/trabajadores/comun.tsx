import { Ban, CheckCircle2, MoreVertical, Pencil, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { Trabajador, Turno } from "@/lib/asistencia";

// Lo que reciben todas las vistas de Trabajadores. La lógica (cargar,
// guardar, importar) vive en Trabajadores.tsx; las vistas solo muestran.
export type VistaTrabajadoresProps = {
  lista: Trabajador[];
  filtrados: Trabajador[];
  loading: boolean;
  buscar: string;
  setBuscar: (v: string) => void;
  verInactivos: boolean;
  setVerInactivos: (v: boolean) => void;
  turnos: Turno[];
  turnoPorId: Map<string, Turno>;
  leyendo: boolean;
  onImportar: () => void;
  onAgregar: () => void;
  onEditar: (w: Trabajador) => void;
  onToggleActivo: (w: Trabajador) => void;
  onEliminar: (w: Trabajador) => void;
  /** Selector "Ver como" (Tabla / Por turno / Fotochecks) para la barra de filtros */
  selectorVista?: React.ReactNode;
};

export const AccionesTrabajador = ({
  w,
  onEditar,
  onToggleActivo,
  onEliminar,
}: { w: Trabajador } & Pick<VistaTrabajadoresProps, "onEditar" | "onToggleActivo" | "onEliminar">) => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button variant="ghost" size="icon" aria-label={`Acciones para ${w.nombre_completo}`}>
        <MoreVertical className="h-4 w-4" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      <DropdownMenuItem onSelect={() => onEditar(w)}>
        <Pencil className="mr-2 h-4 w-4" />
        Editar
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => onToggleActivo(w)}>
        {w.activo ? <Ban className="mr-2 h-4 w-4" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
        {w.activo ? "Desactivar (cese)" : "Activar"}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => onEliminar(w)}>
        <Trash2 className="mr-2 h-4 w-4" />
        Eliminar
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
);

export const Buscador = ({
  buscar,
  setBuscar,
  className,
}: Pick<VistaTrabajadoresProps, "buscar" | "setBuscar"> & { className?: string }) => (
  <div className={"relative min-w-[220px] flex-1 " + (className ?? "")}>
    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
    <Input
      placeholder="Buscar por nombre, DNI, cargo o área"
      value={buscar}
      onChange={(e) => setBuscar(e.target.value)}
      className="pl-9"
      aria-label="Buscar trabajador"
    />
  </div>
);

export const mensajeVacio = (lista: Trabajador[]) =>
  lista.length === 0
    ? "Aún no hay trabajadores. Agrégalos uno por uno o importa un Excel con DNI y nombre."
    : "Ningún trabajador coincide con la búsqueda.";

// Iniciales del trabajador; los responsables de área van en color pino
export const AvatarTrabajador = ({ w, className }: { w: Trabajador; className?: string }) => {
  const partes = w.nombre_completo.trim().split(/\s+/);
  const ini = ((partes[0]?.[0] ?? "") + (partes[1]?.[0] ?? "")).toUpperCase() || "?";
  return (
    <span
      aria-hidden
      className={cn(
        "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
        w.es_responsable ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground",
        className
      )}
    >
      {ini}
    </span>
  );
};

export const EtiquetaResponsable = ({ w, className }: { w: Trabajador; className?: string }) =>
  w.es_responsable ? (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary",
        className
      )}
    >
      Responsable{w.area ? ` · ${w.area}` : ""}
    </span>
  ) : null;
