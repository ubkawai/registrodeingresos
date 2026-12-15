import { useEffect, useState } from "react";
import { CalendarDays } from "lucide-react";
import { format, isValid, parse } from "date-fns";
import { es } from "date-fns/locale";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

// Fecha siempre en dd/mm/aaaa. El campo nativo (type="date") usa el idioma del
// navegador y en uno en inglés sale mm/dd/aaaa. Por fuera se usa "aaaa-mm-dd".

const aTexto = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "");

const aFecha = (iso: string) => (iso ? new Date(`${iso}T12:00:00`) : undefined);

// "15/12/2026" -> "2026-12-15"; null si está incompleta o no existe
const aIso = (texto: string) => {
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(texto)) return null;
  const d = parse(texto, "dd/MM/yyyy", new Date());
  return isValid(d) && d.getFullYear() >= 2000 ? format(d, "yyyy-MM-dd") : null;
};

// Pone las barras mientras se escribe: "15122026" o "5/1/2026" también valen
const conBarras = (s: string) => {
  const n = s
    .replace(/^(\d)\//, (_, d) => `0${d}/`)
    .replace(/^(\d{2}\/)(\d)\//, (_, a, m) => `${a}0${m}/`)
    .replace(/\D/g, "")
    .slice(0, 8);
  return [n.slice(0, 2), n.slice(2, 4), n.slice(4)].filter(Boolean).join("/");
};

export const CampoFecha = ({
  id,
  value,
  onChange,
  min,
  max,
  permiteVacio = false,
  required,
  className,
  inputClassName,
  "aria-label": ariaLabel,
}: {
  id?: string;
  value: string;
  onChange: (iso: string) => void;
  min?: string;
  max?: string;
  permiteVacio?: boolean;
  required?: boolean;
  className?: string;
  inputClassName?: string;
  "aria-label"?: string;
}) => {
  const [texto, setTexto] = useState(aTexto(value));
  const [abierto, setAbierto] = useState(false);

  useEffect(() => setTexto(aTexto(value)), [value]);

  const enRango = (iso: string) => (!min || iso >= min) && (!max || iso <= max);

  const escribir = (crudo: string) => {
    // Al borrar no se reacomoda, para no mover el cursor
    const t = crudo.length > texto.length ? conBarras(crudo) : crudo.replace(/[^\d/]/g, "");
    setTexto(t);
    const iso = aIso(t);
    if (iso && enRango(iso) && iso !== value) onChange(iso);
  };

  // Al salir con una fecha incompleta o no permitida vuelve la anterior
  const salir = () => {
    if (!texto && permiteVacio) {
      if (value) onChange("");
      return;
    }
    const iso = aIso(texto);
    if (!iso || !enRango(iso)) setTexto(aTexto(value));
  };

  return (
    <div className={cn("relative w-[9.5rem]", className)}>
      <Input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        placeholder="dd/mm/aaaa"
        value={texto}
        onChange={(e) => escribir(e.target.value)}
        onBlur={salir}
        required={required}
        aria-label={ariaLabel}
        className={cn("pr-9 tabular-nums", inputClassName)}
      />
      <Popover open={abierto} onOpenChange={setAbierto}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="Abrir calendario"
            className="absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-r-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <CalendarDays className="h-4 w-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="end">
          <Calendar
            mode="single"
            locale={es}
            selected={aFecha(value)}
            defaultMonth={aFecha(value)}
            disabled={(d) => !enRango(format(d, "yyyy-MM-dd"))}
            onSelect={(d) => {
              if (d) onChange(format(d, "yyyy-MM-dd"));
              setAbierto(false);
            }}
            initialFocus
          />
        </PopoverContent>
      </Popover>
    </div>
  );
};
