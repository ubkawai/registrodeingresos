import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { duracion, horaDe, hhmm, resumirJornada, type Jornada } from "@/lib/asistencia";
import { minutosDesde, nombreDe, type VistaHoyProps } from "./comun";

// Vista "Línea de tiempo" del día. Cada persona es una fila sobre una
// regla de horas: el turno programado en contorno, lo trabajado en color,
// el refrigerio en ámbar y una línea marca la hora actual.

const HORA = 3600_000;
const ms = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : null);

type Fila = {
  key: string;
  nombre: string;
  estado: string;
  tonoEstado: string;
  plan?: [number, number] | null;
  /** De la hora de ingreso programada a la entrada, si llegó tarde */
  tarde?: [number, number] | null;
  tramo?: [number, number] | null;
  colorTramo?: string;
  refri?: [number, number] | null;
  sinCerrar?: boolean;
  marca?: string;
};

export const VistaLinea = ({ grupos, ahora, onActualizar, selectorVista }: VistaHoyProps) => {
  const { dentro, refrigerio, salieron, sinSalida, pendientes, tardanzas } = grupos;
  const t = ahora.getTime();
  const hoy = format(ahora, "yyyy-MM-dd");

  const plan = (j: Jornada): [number, number] | null => {
    const a = ms(j.programada_inicio);
    const b = ms(j.programada_fin);
    return a && b ? [a, b] : null;
  };

  const filaJornada = (j: Jornada): Fila => {
    const r = resumirJornada(j);
    const entrada = ms(r.entrada?.marcado_at) ?? ms(j.entrada_at)!;
    const salida = ms(r.salida?.marcado_at);
    const ini = ms(r.inicioRef?.marcado_at);
    const fin = ms(r.finRef?.marcado_at);
    const enRefri = ini != null && fin == null && salida == null;
    const inicioPlan = ms(j.programada_inicio);
    const tarde = r.tardanzaMin > 0 && inicioPlan != null;
    const textoTarde = tarde ? ` · ${duracion(r.tardanzaMin)} tarde` : "";
    const excedido = enRefri && j.refrigerio_min > 0 && (t - ini) / 60000 > j.refrigerio_min;
    return {
      key: j.id,
      nombre: nombreDe(j),
      estado: salida
        ? `Salió ${horaDe(r.salida?.marcado_at)} · ${duracion(r.trabajadoMin)}${textoTarde}`
        : enRefri
          ? `Refrigerio · ${duracion((t - ini!) / 60000)}${excedido ? " (excedido)" : ""}${textoTarde}`
          : `Dentro · ${duracion(minutosDesde(j.entrada_at, ahora))}${textoTarde}`,
      tonoEstado: excedido || tarde ? "text-destructive" : "text-muted-foreground",
      plan: plan(j),
      tarde: tarde ? [inicioPlan, entrada] : null,
      tramo: [entrada, salida ?? t],
      colorTramo: salida ? "bg-accent" : "bg-success",
      refri: ini != null ? [ini, fin ?? salida ?? t] : null,
    };
  };

  const enCurso = [...dentro, ...refrigerio]
    .sort((a, b) => a.entrada_at.localeCompare(b.entrada_at))
    .map(filaJornada);
  const terminadas = salieron.map(filaJornada);
  const atencion: Fila[] = [
    ...pendientes.map(({ w, t: turno }) => {
      const a = new Date(`${hoy}T${turno!.hora_inicio}`).getTime();
      let b = new Date(`${hoy}T${turno!.hora_fin}`).getTime();
      if (b <= a) b += 24 * HORA;
      return {
        key: w.dni,
        nombre: w.nombre_completo,
        estado: `Sin marca · turno desde ${hhmm(turno!.hora_inicio)}`,
        tonoEstado: "text-destructive",
        plan: [a, b] as [number, number],
        marca: "sin entrada",
      };
    }),
    ...sinSalida.map((j) => ({
      ...filaJornada(j),
      estado: `Olvidó la salida · entró ${format(new Date(j.entrada_at), "dd/MM HH:mm")}`,
      tonoEstado: "text-destructive",
      colorTramo: "bg-destructive/40",
      sinCerrar: true,
    })),
  ];

  // Ventana visible: de la primera hora con actividad hasta un poco después de ahora
  const todas = [...atencion, ...enCurso, ...terminadas];
  const puntos = todas.flatMap((f) => [f.plan, f.tramo].flat().filter((x): x is number => x != null));
  let desde = Math.min(t - 6 * HORA, ...puntos);
  let hasta = Math.max(t + HORA, ...puntos.filter((p) => p <= t + 12 * HORA));
  desde = Math.floor(desde / HORA) * HORA;
  hasta = Math.ceil(hasta / HORA) * HORA;
  if (hasta - desde > 26 * HORA) desde = hasta - 26 * HORA;
  const span = hasta - desde;
  const pct = (x: number) => `${(Math.min(Math.max(x, desde), hasta) - desde) / span * 100}%`;
  const ancho = ([a, b]: [number, number]) =>
    `${(Math.min(b, hasta) - Math.max(a, desde)) / span * 100}%`;

  const paso = span > 14 * HORA ? 3 : span > 8 * HORA ? 2 : 1;
  const horas: number[] = [];
  for (let h = desde; h <= hasta; h += paso * HORA) horas.push(h);

  const resumen = [
    { n: dentro.length, txt: "dentro", c: "bg-success" },
    { n: refrigerio.length, txt: "en refrigerio", c: "bg-warning" },
    { n: salieron.length, txt: "salieron", c: "bg-accent" },
    { n: pendientes.length + sinSalida.length, txt: "por revisar", c: "bg-destructive" },
  ];

  const seccion = (titulo: string, filas: Fila[]) =>
    filas.length === 0 ? null : (
      <>
        <li className="bg-muted/60 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {titulo} <span className="tabular-nums">· {filas.length}</span>
        </li>
        {filas.map((f) => (
          <li key={f.key} className="grid gap-x-4 gap-y-1.5 px-4 py-2.5 sm:grid-cols-[13rem_1fr] sm:items-center">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{f.nombre}</p>
              <p className={cn("text-xs", f.tonoEstado)}>{f.estado}</p>
            </div>
            <div className="relative h-6">
              {horas.map((h) => (
                <span key={h} className="absolute inset-y-0 w-px bg-border" style={{ left: pct(h) }} aria-hidden />
              ))}
              {f.plan && (
                <span
                  className={cn(
                    "absolute inset-y-0.5 rounded border border-dashed",
                    f.marca ? "border-destructive bg-destructive/[0.06]" : "border-foreground/25"
                  )}
                  style={{ left: pct(f.plan[0]), width: ancho(f.plan) }}
                />
              )}
              {f.marca && f.plan && (
                <span
                  className="absolute top-1/2 -translate-y-1/2 pl-2 text-[11px] font-semibold text-destructive"
                  style={{ left: pct(f.plan[0]) }}
                >
                  {f.marca}
                </span>
              )}
              {/* Tardanza en rojo, pegada al inicio de lo trabajado */}
              {f.tarde && f.tarde[1] > desde && (
                <span
                  className="absolute inset-y-1.5 min-w-[4px] rounded-l-sm bg-destructive"
                  style={{ right: `calc(100% - ${pct(f.tarde[1])})`, width: ancho(f.tarde) }}
                />
              )}
              {f.tramo && (
                <span
                  className={cn("absolute inset-y-1.5 rounded-sm", f.colorTramo, f.sinCerrar && "rounded-r-none", f.tarde && "rounded-l-none")}
                  style={{ left: pct(f.tramo[0]), width: ancho(f.tramo) }}
                />
              )}
              {f.refri && (
                <span
                  className="absolute inset-y-1.5 bg-warning"
                  style={{ left: pct(f.refri[0]), width: ancho(f.refri) }}
                />
              )}
              <span className="absolute -inset-y-2.5 w-0.5 bg-foreground" style={{ left: pct(t) }} aria-hidden />
            </div>
          </li>
        ))}
      </>
    );

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-sign text-4xl font-bold leading-none">Hoy</h1>
          <p className="mt-2 inline-block text-sm text-muted-foreground first-letter:uppercase">
            {format(ahora, "EEEE d 'de' MMMM", { locale: es })}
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

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        {resumen.map((r) => (
          <span key={r.txt} className="flex items-center gap-2">
            <span className={cn("h-2.5 w-2.5 rounded-full", r.c)} aria-hidden />
            <b className="font-sign text-2xl leading-none tabular-nums">{r.n}</b>
            <span className="text-muted-foreground">{r.txt}</span>
          </span>
        ))}
        {tardanzas.length > 0 && (
          <span className="font-semibold text-destructive">
            {tardanzas.length} {tardanzas.length === 1 ? "tardanza" : "tardanzas"}
          </span>
        )}
      </div>

      <section className="overflow-hidden rounded-lg border bg-card">
        {/* Regla de horas */}
        <div className="grid gap-x-4 border-b px-4 pb-2 pt-3 sm:grid-cols-[13rem_1fr]">
          <span className="hidden text-xs text-muted-foreground sm:block">Trabajador</span>
          <div className="relative h-4">
            {horas.map((h, i) => (
              <span
                key={h}
                className={cn(
                  "absolute -translate-x-1/2 text-[11px] tabular-nums text-muted-foreground",
                  i === 0 && "translate-x-0",
                  i % 2 === 1 && "max-sm:hidden",
                  Math.abs(h - t) < span * 0.07 && "invisible"
                )}
                style={{ left: pct(h) }}
              >
                {format(h, "HH:mm")}
              </span>
            ))}
            <span
              className="absolute -top-1 -translate-x-1/2 rounded bg-foreground px-1 text-[11px] font-semibold tabular-nums text-background"
              style={{ left: pct(t) }}
            >
              {format(t, "HH:mm")}
            </span>
          </div>
        </div>

        {todas.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-muted-foreground">
            Todavía no hay marcas hoy. Cada entrada aparecerá aquí como una barra.
          </p>
        ) : (
          <ul className="divide-y">
            {seccion("Por revisar", atencion)}
            {seccion("En el turno", enCurso)}
            {seccion("Ya salieron", terminadas)}
          </ul>
        )}

        <div className="flex flex-wrap gap-x-5 gap-y-1 border-t px-4 py-2.5 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-5 rounded border border-dashed border-foreground/40" /> turno programado
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-5 rounded-sm bg-destructive" /> tardanza
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-5 rounded-sm bg-success" /> trabajando
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-5 rounded-sm bg-warning" /> refrigerio
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-5 rounded-sm bg-accent" /> jornada cerrada
          </span>
        </div>
      </section>
    </div>
  );
};
