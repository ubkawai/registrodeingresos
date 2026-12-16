import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { duracion, estadoJornada, horaDe, resumirJornada } from "@/lib/asistencia";
import { minutosDesde, nombreDe, type VistaHoyProps } from "./comun";
import { EscenaGlorieta } from "./EscenaGlorieta";
import { EscenaPlaya } from "./EscenaPlaya";
import { Bloque, Persona, RequierenAtencion } from "./piezas";

// Vista "Fusión": fusión de la Original y la Barra. De la Original: los cuatro
// recuadros y la cuadrícula de dos columnas. De la Barra: el encabezado en
// vivo, la proporción de cada estado, iniciales, barras de avance y etiquetas.

const ESTADO = { dentro: "Dentro", refrigerio: "Refrigerio", salio: "Salió" } as const;

export const VistaFusion = ({ grupos, ahora, onActualizar, selectorVista }: VistaHoyProps) => {
  const { dentro, refrigerio, salieron, sinSalida, pendientes, tardanzas } = grupos;
  const conJornada = dentro.length + refrigerio.length + salieron.length;
  const total = conJornada + pendientes.length;

  const recuadros = [
    { label: "Dentro", value: dentro.length, base: total, color: "bg-success", texto: "" },
    { label: "En refrigerio", value: refrigerio.length, base: total, color: "bg-warning", texto: "" },
    { label: "Salieron hoy", value: salieron.length, base: total, color: "bg-accent", texto: "" },
    {
      label: "Tardanzas hoy",
      value: tardanzas.length,
      base: conJornada,
      color: "bg-destructive",
      texto: tardanzas.length > 0 ? "text-destructive" : "",
    },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-sign text-4xl font-bold leading-none">Hoy</h1>
          <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
            <span className="relative flex h-2 w-2" aria-hidden>
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60 motion-reduce:hidden" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
            </span>
            <span className="inline-block first-letter:uppercase">
              {format(ahora, "EEEE d 'de' MMMM", { locale: es })}
            </span>
            <span aria-hidden>·</span>
            <span>en vivo, {format(ahora, "HH:mm")}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectorVista}
          <Button variant="outline" size="sm" onClick={onActualizar}>
            <RefreshCw className="mr-2 h-4 w-4" />
            Actualizar
          </Button>
        </div>
      </header>

      {/* Recuadros de la Original, cada uno con su parte de la barra */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {recuadros.map((r) => {
          const pct = r.base > 0 ? (r.value / r.base) * 100 : 0;
          return (
            <div key={r.label} className="relative overflow-hidden rounded-lg border bg-card">
              {r.label === "En refrigerio" && (
                <EscenaGlorieta
                  personas={refrigerio.length}
                  className="absolute bottom-1.5 right-0 w-20 max-[350px]:hidden min-[380px]:w-[5.5rem] sm:max-md:hidden lg:w-28 xl:w-36"
                />
              )}
              {(r.label === "Dentro" || r.label === "Salieron hoy" || r.label === "Tardanzas hoy") && (
                <EscenaPlaya
                  noche={r.label === "Salieron hoy"}
                  corriendo={r.label === "Tardanzas hoy"}
                  // En "Salieron" van los que faltan salir: se vacía conforme marcan
                  personas={r.label === "Salieron hoy" ? dentro.length + refrigerio.length : r.value}
                  className={
                    r.label === "Dentro"
                      ? "absolute bottom-1.5 right-0 w-[5.5rem] lg:w-36"
                      : "absolute bottom-1.5 right-0 w-20 max-[350px]:hidden min-[380px]:w-[5.5rem] sm:max-md:hidden lg:w-28 xl:w-36"
                  }
                />
              )}
              <div className="relative p-4 pb-3">
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <span className={cn("h-2 w-2 rounded-full", r.color)} aria-hidden />
                  {r.label}
                </p>
                <p className={cn("font-sign mt-1 text-4xl font-bold leading-none tabular-nums", r.texto)}>
                  {r.value}
                </p>
                <p className="mt-1.5 text-xs tabular-nums text-muted-foreground">
                  {r.base > 0 ? `${Math.round(pct)}% de ${r.base}` : "—"}
                </p>
              </div>
              <div className="h-1.5 bg-muted" aria-hidden>
                <div
                  className={cn("h-full transition-[width] duration-500 ease-out", r.color)}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Lo que hay que resolver, igual que en la Barra */}
      <RequierenAtencion pendientes={pendientes} sinSalida={sinSalida} />

      {/* Cuadrícula de la Original con las filas de la Barra */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Bloque titulo="Dentro ahora" punto="bg-success" cantidad={dentro.length} vacio="Nadie dentro en este momento.">
          {dentro.map((j) => {
            const r = resumirJornada(j);
            const inicio = new Date(j.entrada_at).getTime();
            const fin = j.programada_fin ? new Date(j.programada_fin).getTime() : null;
            const avance = fin && fin > inicio ? (ahora.getTime() - inicio) / (fin - inicio) : null;
            return (
              <Persona
                key={j.id}
                nombre={nombreDe(j)}
                detalle={`${j.turno_nombre ?? "Sin turno"} · entró ${horaDe(r.entrada?.marcado_at)}${
                  fin ? ` · sale ${horaDe(j.programada_fin)}` : ""
                }`}
                etiqueta={r.tardanzaMin > 0 ? { texto: `${r.tardanzaMin} min tarde`, tono: "destructive" } : undefined}
                derecha={duracion(minutosDesde(j.entrada_at, ahora))}
                avance={avance}
                tonoAvance={avance != null && avance > 1 ? "bg-accent" : "bg-success"}
              />
            );
          })}
        </Bloque>

        {/* Refrigerio suele ser corto: debajo va quién llegó tarde */}
        <div className="min-w-0 space-y-6">
        <Bloque titulo="En refrigerio" punto="bg-warning" cantidad={refrigerio.length} vacio="Nadie en refrigerio.">
          {refrigerio.map((j) => {
            const r = resumirJornada(j);
            const desde = r.inicioRef?.marcado_at;
            const min = desde ? minutosDesde(desde, ahora) : 0;
            const excedido = j.refrigerio_min > 0 && min > j.refrigerio_min;
            return (
              <Persona
                key={j.id}
                nombre={nombreDe(j)}
                detalle={`desde ${horaDe(desde)} · ${j.refrigerio_min} min asignados`}
                etiqueta={
                  excedido ? { texto: `+${Math.round(min - j.refrigerio_min)} min`, tono: "destructive" } : undefined
                }
                derecha={duracion(min)}
                avance={j.refrigerio_min > 0 ? min / j.refrigerio_min : null}
                tonoAvance={excedido ? "bg-destructive" : "bg-warning"}
              />
            );
          })}
        </Bloque>

        <Bloque titulo="Llegaron tarde hoy" punto="bg-destructive" cantidad={tardanzas.length} vacio="Nadie llegó tarde hoy.">
          {tardanzas.map((j) => {
            const r = resumirJornada(j);
            return (
              <Persona
                key={j.id}
                nombre={nombreDe(j)}
                detalle={`Turno ${horaDe(j.programada_inicio)} · entró ${horaDe(r.entrada?.marcado_at)}`}
                etiqueta={{ texto: `${duracion(r.tardanzaMin)} tarde`, tono: "destructive" }}
                derecha={ESTADO[estadoJornada(j) ?? "dentro"]}
              />
            );
          })}
        </Bloque>
        </div>

        <Bloque className="lg:col-span-2" titulo="Salieron hoy" punto="bg-accent" cantidad={salieron.length} vacio="Nadie ha salido todavía.">
          {salieron.map((j) => {
            const r = resumirJornada(j);
            return (
              <Persona
                key={j.id}
                nombre={nombreDe(j)}
                detalle={`${horaDe(r.entrada?.marcado_at)} – ${horaDe(r.salida?.marcado_at)}`}
                etiqueta={
                  r.sobretiempoMin > 0 ? { texto: `+${duracion(r.sobretiempoMin)} extra`, tono: "accent" } : undefined
                }
                derecha={duracion(r.trabajadoMin)}
              />
            );
          })}
        </Bloque>
      </div>

    </div>
  );
};
