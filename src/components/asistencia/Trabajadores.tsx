import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Clock, IdCard, Loader2, Table2 } from "lucide-react";
import { lookupDni } from "@/lib/dni";
import { parsePadronFile, type PersonaPadron } from "@/lib/padron";
import { turnoHorario, type Trabajador, type Turno } from "@/lib/asistencia";

import { VistaTabla } from "./trabajadores/VistaTabla";
import { VistaTurnos } from "./trabajadores/VistaTurnos";
import { VistaFotocheck } from "./trabajadores/VistaFotocheck";

// Formas de ver la lista; cada usuario elige la suya (se recuerda)
const VISTAS = [
  { id: "tabla", nombre: "Tabla", icono: Table2, Vista: VistaTabla },
  { id: "turnos", nombre: "Por turno", icono: Clock, Vista: VistaTurnos },
  { id: "fotocheck", nombre: "Fotochecks", icono: IdCard, Vista: VistaFotocheck },
] as const;
type VistaId = (typeof VISTAS)[number]["id"];
const CLAVE_VISTA = "trabajadores-diseno";

// Áreas del personal, todas al mismo nivel. "Operario" es un cargo, no un área.
const AREAS = ["Dirección", "Administración", "Recepción", "Cocina", "Limpieza", "Mantenimiento", "Vigilancia"] as const;
type Area = (typeof AREAS)[number];
const SIN_AREA = "sin-area";
const CARGOS_SUGERIDOS: Record<Area, string[]> = {
  Dirección: ["Encargado(a) del centro"],
  Administración: ["Administrador(a)", "Contador", "Asistente administrativo"],
  Recepción: ["Recepcionista", "Encargado de reservas"],
  Cocina: ["Cocinero", "Ayudante de cocina"],
  Limpieza: ["Jefe(a) de limpieza", "Operario de limpieza", "Lavandería"],
  Mantenimiento: ["Técnico de mantenimiento", "Operario de mantenimiento", "Jardinero"],
  Vigilancia: ["Vigilante"],
};

const SIN_TURNO = "sin-turno";
const MENSUAL = "horario-mensual";

// Valor del selector de turno -> columnas del trabajador
const turnoFila = (v: string) => ({
  turno_id: v === SIN_TURNO || v === MENSUAL ? null : v,
  horario_mensual: v === MENSUAL,
});

export const Trabajadores = ({ turnos }: { turnos: Turno[] }) => {
  const [lista, setLista] = useState<Trabajador[]>([]);
  const [loading, setLoading] = useState(true);
  const [buscar, setBuscar] = useState("");
  const [verInactivos, setVerInactivos] = useState(false);
  const [editando, setEditando] = useState<Trabajador | "nuevo" | null>(null);
  const [importando, setImportando] = useState<PersonaPadron[] | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [vista, setVista] = useState<VistaId>(() => {
    const v = localStorage.getItem(CLAVE_VISTA);
    return VISTAS.some((x) => x.id === v) ? (v as VistaId) : "tabla";
  });
  const elegirVista = (v: VistaId) => {
    setVista(v);
    localStorage.setItem(CLAVE_VISTA, v);
  };

  const turnoPorId = useMemo(() => new Map(turnos.map((t) => [t.id, t])), [turnos]);

  const load = async () => {
    const { data, error } = await supabase
      .from("trabajadores")
      .select("*")
      .order("nombre_completo", { ascending: true });
    setLoading(false);
    if (error) toast.error("No se pudieron cargar los trabajadores: " + error.message);
    else setLista(data ?? []);
  };

  useEffect(() => {
    load();
  }, []);

  const filtrados = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    return lista
      .filter(
      (w) =>
        (verInactivos || w.activo) &&
        (!q ||
          w.dni.includes(q) ||
          w.nombre_completo.toLowerCase().includes(q) ||
          w.cargo?.toLowerCase().includes(q) ||
          w.area?.toLowerCase().includes(q))
      )
      .sort((a, b) => (b.es_responsable ? 1 : 0) - (a.es_responsable ? 1 : 0));
  }, [lista, buscar, verInactivos]);

  const toggleActivo = async (w: Trabajador) => {
    const { error } = await supabase
      .from("trabajadores")
      .update({ activo: !w.activo })
      .eq("dni", w.dni);
    if (error) toast.error(error.message);
    else {
      toast.success(w.activo ? `${w.nombre_completo} desactivado` : `${w.nombre_completo} activado`);
      load();
    }
  };

  const eliminar = async (w: Trabajador) => {
    if (!window.confirm(`¿Eliminar a ${w.nombre_completo}? Solo es posible si nunca marcó.`)) return;
    const { error } = await supabase.from("trabajadores").delete().eq("dni", w.dni);
    if (error) {
      toast.error(
        error.code === "23503"
          ? "Tiene marcas de asistencia (se conservan 5 años). Desactívalo en su lugar."
          : error.message
      );
      return;
    }
    toast.success("Trabajador eliminado");
    load();
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setLeyendo(true);
    try {
      // Aquí el DNI es obligatorio: se dejan fuera las filas que solo traen nombre
      const personas = (await parsePadronFile(file)).personas.filter((p) => p.dni);
      if (!personas.length) {
        toast.error(`No se encontraron DNI en "${file.name}"`);
        return;
      }
      setImportando(personas);
    } catch (err: any) {
      toast.error("No se pudo leer el archivo: " + (err?.message ?? ""));
    } finally {
      setLeyendo(false);
    }
  };

  const Vista = VISTAS.find((v) => v.id === vista)?.Vista ?? VistaTabla;

  return (
    <div className="space-y-6">
      <input ref={fileRef} type="file" accept=".xlsx,.csv,.txt,.pdf" className="hidden" onChange={handleFile} />

      <Vista
        selectorVista={
          <div
            role="radiogroup"
            aria-label="Ver como"
            className="flex shrink-0 items-center rounded-md border bg-card p-0.5"
          >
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
        lista={lista}
        filtrados={filtrados}
        loading={loading}
        buscar={buscar}
        setBuscar={setBuscar}
        verInactivos={verInactivos}
        setVerInactivos={setVerInactivos}
        turnos={turnos}
        turnoPorId={turnoPorId}
        leyendo={leyendo}
        onImportar={() => fileRef.current?.click()}
        onAgregar={() => setEditando("nuevo")}
        onEditar={setEditando}
        onToggleActivo={toggleActivo}
        onEliminar={eliminar}
      />

      <TrabajadorDialog
        trabajador={editando}
        turnos={turnos}
        onClose={() => setEditando(null)}
        onSaved={() => {
          setEditando(null);
          load();
        }}
      />

      <ImportarDialog
        personas={importando}
        turnos={turnos}
        existentes={new Set(lista.map((w) => w.dni))}
        onClose={() => setImportando(null)}
        onDone={() => {
          setImportando(null);
          load();
        }}
      />
    </div>
  );
};

const TurnoSelect = ({
  turnos,
  value,
  onChange,
}: {
  turnos: Turno[];
  value: string;
  onChange: (v: string) => void;
}) => (
  <Select value={value} onValueChange={onChange}>
    <SelectTrigger>
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      <SelectItem value={SIN_TURNO}>Sin turno</SelectItem>
      <SelectItem value={MENSUAL}>Rotativo (horario mensual)</SelectItem>
      {turnos
        .filter((t) => t.activo || t.id === value)
        .map((t) => (
          <SelectItem key={t.id} value={t.id}>
            {t.nombre} · {turnoHorario(t)}
          </SelectItem>
        ))}
    </SelectContent>
  </Select>
);

const TrabajadorDialog = ({
  trabajador,
  turnos,
  onClose,
  onSaved,
}: {
  trabajador: Trabajador | "nuevo" | null;
  turnos: Turno[];
  onClose: () => void;
  onSaved: () => void;
}) => {
  const nuevo = trabajador === "nuevo";
  const [dni, setDni] = useState("");
  const [nombre, setNombre] = useState("");
  const [cargo, setCargo] = useState("");
  const [area, setArea] = useState("");
  const [responsable, setResponsable] = useState(false);
  const [turnoId, setTurnoId] = useState(SIN_TURNO);
  const [buscando, setBuscando] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!trabajador) return;
    const w = trabajador === "nuevo" ? null : trabajador;
    setDni(w?.dni ?? "");
    setNombre(w?.nombre_completo ?? "");
    setCargo(w?.cargo ?? "");
    setArea(w?.area ?? "");
    setResponsable(w?.es_responsable ?? false);
    setTurnoId(w?.horario_mensual ? MENSUAL : (w?.turno_id ?? SIN_TURNO));
  }, [trabajador]);

  const buscarNombre = async () => {
    if (!/^\d{8}$/.test(dni)) {
      toast.error("El DNI debe tener 8 dígitos");
      return;
    }
    setBuscando(true);
    const res = await lookupDni(dni);
    setBuscando(false);
    if (res.ok) setNombre(res.persona.nombre_completo);
    else toast.error("No se encontró el nombre; escríbelo a mano");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{8}$/.test(dni)) {
      toast.error("El DNI debe tener 8 dígitos");
      return;
    }
    setSaving(true);
    const fila = {
      nombre_completo: nombre.trim(),
      cargo: cargo.trim() || null,
      area: area.trim() || null,
      es_responsable: responsable,
      ...turnoFila(turnoId),
    };
    const { error } = nuevo
      ? await supabase.from("trabajadores").insert({ dni, ...fila })
      : await supabase.from("trabajadores").update(fila).eq("dni", dni);
    setSaving(false);
    if (error) {
      toast.error(error.code === "23505" ? "Ya existe un trabajador con ese DNI" : error.message);
      return;
    }
    toast.success(nuevo ? "Trabajador agregado" : "Cambios guardados");
    onSaved();
  };

  return (
    <Dialog open={!!trabajador} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{nuevo ? "Agregar trabajador" : "Editar trabajador"}</DialogTitle>
          </DialogHeader>

          <div className="space-y-1.5">
            <Label htmlFor="w-dni">DNI</Label>
            <div className="flex gap-2">
              <Input
                id="w-dni"
                value={dni}
                onChange={(e) => setDni(e.target.value.replace(/\D/g, "").slice(0, 8))}
                inputMode="numeric"
                disabled={!nuevo}
                required
                autoFocus={nuevo}
                className="dni"
              />
              {nuevo && (
                <Button type="button" variant="outline" onClick={buscarNombre} disabled={buscando}>
                  {buscando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Buscar nombre
                </Button>
              )}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="w-nombre">Apellidos y nombres</Label>
            <Input id="w-nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} required />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="w-area">Área</Label>
              <Select value={area || SIN_AREA} onValueChange={(v) => setArea(v === SIN_AREA ? "" : v)}>
                <SelectTrigger id="w-area">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={SIN_AREA}>Sin área</SelectItem>
                  {AREAS.map((a) => (
                    <SelectItem key={a} value={a}>
                      {a}
                    </SelectItem>
                  ))}
                  {/* Un área antigua que no está en la lista se conserva */}
                  {area && !AREAS.includes(area as Area) && (
                    <SelectItem value={area}>{area} (anterior)</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="w-cargo">Cargo</Label>
              <Input
                id="w-cargo"
                value={cargo}
                onChange={(e) => setCargo(e.target.value)}
                placeholder={`Ej. ${(CARGOS_SUGERIDOS[area as Area] ?? ["Vigilante"])[0]}`}
                list="w-cargos"
              />
              <datalist id="w-cargos">
                {(CARGOS_SUGERIDOS[area as Area] ?? Object.values(CARGOS_SUGERIDOS).flat()).map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
          </div>
          <label className="flex cursor-pointer items-start gap-3 rounded-md border p-3">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]"
              checked={responsable}
              onChange={(e) => setResponsable(e.target.checked)}
            />
            <span>
              <span className="block text-sm font-medium">Responsable de área</span>
              <span className="block text-xs text-muted-foreground">
                Jefe(a) o encargado(a). Se destaca en la lista y aparece primero.
              </span>
            </span>
          </label>
          <div className="space-y-1.5">
            <Label>Turno</Label>
            <TurnoSelect turnos={turnos} value={turnoId} onChange={setTurnoId} />
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Guardar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

const ImportarDialog = ({
  personas,
  turnos,
  existentes,
  onClose,
  onDone,
}: {
  personas: PersonaPadron[] | null;
  turnos: Turno[];
  existentes: Set<string>;
  onClose: () => void;
  onDone: () => void;
}) => {
  const [turnoId, setTurnoId] = useState(SIN_TURNO);
  const [saving, setSaving] = useState(false);

  const nuevos = (personas ?? []).filter((p) => !existentes.has(p.dni) && p.nombre);
  const sinNombre = (personas ?? []).filter((p) => !existentes.has(p.dni) && !p.nombre).length;
  const repetidos = (personas ?? []).filter((p) => existentes.has(p.dni)).length;

  const submit = async () => {
    setSaving(true);
    const { error } = await supabase.from("trabajadores").upsert(
      nuevos.map((p) => ({
        dni: p.dni,
        nombre_completo: p.nombre,
        ...turnoFila(turnoId),
      })),
      { onConflict: "dni", ignoreDuplicates: true }
    );
    setSaving(false);
    if (error) {
      toast.error("No se pudo importar: " + error.message);
      return;
    }
    toast.success(`${nuevos.length} trabajadores agregados`);
    onDone();
  };

  return (
    <Dialog open={!!personas} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Importar trabajadores</DialogTitle>
          <DialogDescription>
            Se agregarán {nuevos.length} trabajadores nuevos.
            {repetidos > 0 && ` ${repetidos} ya estaban registrados y no se modifican.`}
            {sinNombre > 0 && ` ${sinNombre} se omiten por no tener nombre.`}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label>Turno para todos (luego se puede cambiar a cada uno)</Label>
          <TurnoSelect turnos={turnos} value={turnoId} onChange={setTurnoId} />
        </div>
        <ul className="max-h-60 divide-y overflow-y-auto rounded-md border text-sm">
          {nuevos.slice(0, 200).map((p) => (
            <li key={p.dni} className="flex gap-3 px-3 py-1.5">
              <span className="dni text-muted-foreground">{p.dni}</span>
              <span className="truncate">{p.nombre}</span>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={submit} disabled={saving || nuevos.length === 0}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Importar {nuevos.length}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
