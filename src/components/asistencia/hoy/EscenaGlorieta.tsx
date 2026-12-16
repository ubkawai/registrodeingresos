import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Huerequeque, MarYArena } from "./PiezasPlaya";

// Adorno del recuadro "En refrigerio": una glorieta en la playa, con
// una mesa y dos huerequeques en el techo. Hay tantas
// personas sentadas como gente en refrigerio; cada una que se suma entra
// caminando y toma asiento. Los movimientos están en index.css (.glorieta-*).

type Asiento = {
  x: number;
  y: number;
  lado: "fondo" | "izquierda" | "derecha" | "frente";
  plato: [number, number];
  ropa: string;
};

// En el orden en que se van ocupando
const ASIENTOS: Asiento[] = [
  { x: 55, y: 40, lado: "fondo", plato: [55, 38.6], ropa: "#1F7A8C" },
  { x: 33, y: 52, lado: "izquierda", plato: [45.5, 41], ropa: "#C8553D" },
  { x: 87, y: 52, lado: "derecha", plato: [74.5, 41], ropa: "#3C6E47" },
  { x: 65, y: 40, lado: "fondo", plato: [65, 38.6], ropa: "#7A4E9E" },
  { x: 45, y: 40, lado: "fondo", plato: [47.5, 39.2], ropa: "#B8860B" },
  { x: 75, y: 40, lado: "fondo", plato: [72.5, 39.2], ropa: "#2E5FA3" },
  { x: 51, y: 56, lado: "frente", plato: [53, 43.4], ropa: "#A23B72" },
  { x: 69, y: 56, lado: "frente", plato: [67, 43.4], ropa: "#4B5563" },
];

const PIEL = "#8A5A3C";

const Banco = ({ x, y }: { x: number; y: number }) => (
  <g stroke="#6B4226" strokeWidth="1" strokeLinecap="round">
    <path d={`M${x - 2.4} ${y - 5.6}L${x - 3} ${y}M${x + 2.4} ${y - 5.6}L${x + 3} ${y}`} />
    <path d={`M${x - 3.4} ${y - 6}h6.8`} strokeWidth="1.8" stroke="#8B5A33" />
  </g>
);

// (0,0) = donde apoya: los pies, o el borde de la mesa para los del fondo
const Sentado = ({ lado, ropa }: Pick<Asiento, "lado" | "ropa">) => {
  if (lado === "fondo")
    return (
      <g strokeLinecap="round" fill="none">
        <path d="M0 0V-7.5" stroke={ropa} strokeWidth="5" />
        <path d="M-2.4-7 -3.8-1.5" stroke={ropa} strokeWidth="1.8" />
        <path className="glorieta-come" d="M2.4-7 4-3.6 1.6-2.4" stroke={ropa} strokeWidth="1.8" strokeLinejoin="round" />
        <circle cy="-12.6" r="3" fill={PIEL} />
        <path d="M-3-12.8a3 3 0 0 1 6 0q-3-1.8-6 0z" fill="#2A1C14" />
      </g>
    );
  if (lado === "frente")
    return (
      <g strokeLinecap="round" fill="none">
        <path d="M0-7V-14" stroke={ropa} strokeWidth="5.4" />
        <path d="M-2.6-13.4 -4.6-9.6M2.6-13.4 4.6-9.6" stroke={ropa} strokeWidth="1.8" />
        <circle cy="-19" r="3.1" fill="#2A1C14" />
      </g>
    );
  return (
    <g transform={lado === "derecha" ? "scale(-1 1)" : undefined} strokeLinecap="round" strokeLinejoin="round" fill="none">
      <path d="M0-7H5.6V-0.4H7" stroke="#33415C" strokeWidth="2.4" />
      <path d="M0-7.6V-14" stroke={ropa} strokeWidth="4.4" />
      <path className="glorieta-come" d="M0.6-13.4 3.6-10.4 7-11.4" stroke={ropa} strokeWidth="1.8" />
      <circle cx="0.6" cy="-19" r="3" fill={PIEL} />
      <path d="M-2.4-18.4a3 3 0 0 1 5-2.6q-2.2.6-2.8 2.6t-1.4 1.6q-.6-.6-.8-1.6z" fill="#2A1C14" />
    </g>
  );
};

const Caminando = ({ ropa }: { ropa: string }) => (
  <g strokeLinecap="round" fill="none">
    <g stroke="#33415C" strokeWidth="2.2" transform="translate(0 -8)">
      <path className="playa-pierna" d="M0 0V8" />
      <path className="playa-pierna playa-contra" d="M0 0V8" />
    </g>
    <path d="M0-9V-15" stroke={ropa} strokeWidth="3.8" />
    <g stroke={ropa} strokeWidth="1.7" transform="translate(0 -15)">
      <path className="playa-brazo" d="M0 0V6" />
      <path className="playa-brazo playa-contra" d="M0 0V6" />
    </g>
    <circle cy="-20" r="2.9" fill={PIEL} />
    <path d="M-2.9-20.2a2.9 2.9 0 0 1 5.4-1.4q-3 .2-5.4 1.4z" fill="#2A1C14" />
  </g>
);

const Comensal = ({ asiento, espera }: { asiento: Asiento; espera: number }) => {
  // La espera se decide al llegar: no cambia aunque luego lleguen más
  const [animationDelay] = useState(`${espera}s`);
  return (
    <g
      className="glorieta-llega"
      style={{ "--x": `${asiento.x}px`, "--y": `${asiento.y}px`, animationDelay } as React.CSSProperties}
    >
      <g className="glorieta-caminando" style={{ animationDelay }}>
        <Caminando ropa={asiento.ropa} />
      </g>
      <g className="glorieta-sentado" style={{ animationDelay }}>
        <Sentado lado={asiento.lado} ropa={asiento.ropa} />
      </g>
    </g>
  );
};

export const EscenaGlorieta = ({ personas, className }: { personas: number; className?: string }) => {
  const id = useId();
  const antes = useRef(0);
  const ocupados = ASIENTOS.slice(0, personas).map((asiento, i) => ({
    asiento,
    i,
    // Si llegan varios a la vez entran en fila
    espera: Math.max(0, i - antes.current) * 0.5,
  }));
  useEffect(() => {
    antes.current = personas;
  }, [personas]);

  const de = (...lados: Asiento["lado"][]) =>
    ocupados
      .filter((o) => lados.includes(o.asiento.lado))
      .map((o) => <Comensal key={o.i} asiento={o.asiento} espera={o.espera} />);
  const demas = personas - ASIENTOS.length;

  return (
    <svg
      viewBox="0 -18 120 78"
      aria-hidden="true"
      className={cn(
        "overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_14%)]",
        className
      )}
    >
      <defs>
        <linearGradient id={`${id}cielo`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#A9DDF0" stopOpacity="0" />
          <stop offset="1" stopColor="#A9DDF0" />
        </linearGradient>
        <linearGradient id={`${id}poste`} x1="0" x2="1">
          <stop offset="0" stopColor="#B98352" />
          <stop offset="1" stopColor="#7F522E" />
        </linearGradient>
      </defs>

      {/* Cielo y playa */}
      <rect y="-12" width="120" height="52" fill={`url(#${id}cielo)`} />
      <MarYArena />

      {/* Piso de la glorieta */}
      <ellipse cx="60" cy="52.6" rx="50" ry="7.2" fill="#8A5C35" />
      <ellipse cx="60" cy="50.8" rx="50" ry="7.2" fill="#D3A56F" />
      <path
        d="M13 48.6h94M10.4 51h99.2M13.5 53.6h93M25 46h70M24 56h72"
        stroke="#B58650"
        strokeWidth="0.4"
      />

      {/* Baranda y postes del fondo */}
      <g stroke="#9C6B40" strokeLinecap="round">
        <path d="M19 33H101M19 43H101" strokeWidth="1.3" />
        <path
          d="M24 33V43M29 33V43M34 33V43M44 33V43M50 33V43M56 33V43M62 33V43M68 33V43M74 33V43M86 33V43M91 33V43M96 33V43"
          strokeWidth="0.7"
        />
        <path d="M39 13V45M81 13V45" strokeWidth="1.8" />
      </g>

      {/* Bancos, mesa y personas, de atrás hacia adelante */}
      <Banco x={33} y={52} />
      <Banco x={87} y={52} />
      {de("fondo")}
      <path d="M58 43H62L63 53H57z" fill="#6B4226" />
      <ellipse cx="60" cy="53.2" rx="7" ry="1.4" fill="#6B4226" />
      <ellipse cx="60" cy="42" rx="20" ry="5" fill="#7A4B28" />
      <ellipse cx="60" cy="40.8" rx="20" ry="5" fill="#A86B3C" />
      <ellipse cx="60" cy="40.5" rx="17.6" ry="4" fill="#BC7F4C" />
      {/* Olla con vapor al centro y un plato por persona */}
      {ocupados.map(({ asiento, i, espera }) => (
        <g key={i} className="glorieta-plato" style={{ animationDelay: `${espera}s` }}>
          <ellipse cx={asiento.plato[0]} cy={asiento.plato[1]} rx="2.7" ry="1" fill="#FFFFFF" />
          <ellipse cx={asiento.plato[0]} cy={asiento.plato[1] - 0.2} rx="1.6" ry="0.6" fill="#E9A23B" />
        </g>
      ))}
      <path d="M57 38.4h6v2q-3 1.6-6 0z" fill="#4A5568" />
      <ellipse cx="60" cy="38.4" rx="3" ry="0.9" fill="#D9772B" />
      <g fill="none" stroke="#FFFFFF" strokeWidth="0.7" strokeLinecap="round">
        <path className="glorieta-vapor" d="M59 36.6q-1.2-1.4 0-2.8t0-2.8" />
        <path className="glorieta-vapor glorieta-vapor-2" d="M61 36.6q1.2-1.4 0-2.8t0-2.8" />
      </g>
      {de("izquierda", "derecha")}
      <Banco x={51} y={56} />
      <Banco x={69} y={56} />
      {de("frente")}

      {/* Postes de delante y techo */}
      <rect x="15.6" y="12" width="3" height="41" fill={`url(#${id}poste)`} />
      <rect x="101.4" y="12" width="3" height="41" fill={`url(#${id}poste)`} />
      <path d="M60-9 8 13Q22 17 38 17.6z" fill="#B5763C" />
      <path d="M60-9 38 17.6Q60 18.8 82 17.6z" fill="#CF9150" />
      <path d="M60-9 82 17.6Q98 17 112 13z" fill="#A2652F" />
      <path
        d="M47 -3.5Q60-1.6 73-3.5M35.5 1.4Q60 5.4 84.5 1.4M22 7.2Q60 12.6 98 7.2"
        fill="none"
        stroke="#7E4C22"
        strokeWidth="0.7"
        opacity="0.7"
      />
      <path d="M8 13Q22 17 38 17.6 60 18.8 82 17.6 98 17 112 13" fill="none" stroke="#7E4C22" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="60" cy="-9.4" r="1.4" fill="#7E4C22" />
      {/* Dos huerequeques suben y bajan por el techo, uno a cada lado */}
      <Huerequeque className="glorieta-ave" sombra="none" />
      <g transform="translate(120 0) scale(-1 1)">
        <Huerequeque className="glorieta-ave glorieta-ave-2" sombra="none" />
      </g>

      {/* Foquitos del alero */}
      <g fill="#FFE08A" stroke="#E0A93B" strokeWidth="0.25">
        {[20, 29, 38, 49, 60, 71, 82, 91, 100].map((x) => (
          <circle key={x} cx={x} cy={19.8 - Math.abs(x - 60) * 0.045} r="1" />
        ))}
      </g>

      {demas > 0 && (
        <g>
          <rect x="99" y="21" width="19" height="10" rx="5" fill="#FFFFFF" stroke="#7E4C22" strokeWidth="0.6" />
          <text x="108.5" y="28.4" textAnchor="middle" fontSize="7" fontWeight="700" fill="#3B2A1A">
            +{demas}
          </text>
        </g>
      )}
    </svg>
  );
};
