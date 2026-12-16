import { useId, useState } from "react";
import { cn } from "@/lib/utils";
import { Demas, Huerequeque, MarYArena } from "./PiezasPlaya";

// Adorno de los recuadros de Hoy, en bucle.
//  - "Dentro" (de día): cada persona llega caminando por la playa y entra a la
//    carpa, mientras un huerequeque corre por la arena.
//  - "Salieron hoy" (noche): una persona por cada una que falta salir; salen de
//    la carpa y se van, y el huerequeque levanta vuelo.
//  - "Tardanzas hoy" (de día): cada persona y el huerequeque pasan corriendo.
// Los movimientos están en index.css (.playa-*);
// con "reducir movimiento" activado la escena queda quieta.

type P = [number, number];
const n = (v: number) => v.toFixed(1);

// Hoja de palmera: un nervio curvo con hojitas que caen a los dos lados
const COPA: P = [60, 12];
const hoja = (control: P, punta: P) => {
  const en = (t: number, i: 0 | 1) =>
    (1 - t) ** 2 * COPA[i] + 2 * t * (1 - t) * control[i] + t ** 2 * punta[i];
  let hojitas = "";
  for (let k = 2; k <= 13; k++) {
    const t = k / 13;
    const [x, y] = [en(t, 0), en(t, 1)];
    const [dx, dy] = [x - en(t - 0.05, 0), y - en(t - 0.05, 1)];
    const l = Math.hypot(dx, dy) || 1;
    const [ux, uy] = [dx / l, dy / l];
    const largo = 6.2 * Math.sin(Math.PI * Math.min(0.92, t * 0.8 + 0.14));
    for (const lado of [1, -1]) {
      // Hacia la punta y hacia afuera, con algo de caída por el peso
      const vx = ux * 0.75 - uy * lado * 0.6;
      const vy = uy * 0.75 + ux * lado * 0.6 + 0.45;
      hojitas += `M${n(x)} ${n(y)}l${n(vx * largo)} ${n(vy * largo)}`;
    }
  }
  return {
    nervio: `M${COPA}Q${control} ${punta}`,
    hojitas,
  };
};

const ATRAS = [hoja([52, -2], [41, 0]), hoja([68, -3], [80, 1]), hoja([60, 2], [63, -8])];
const DELANTE = [hoja([47, 2], [37, 14]), hoja([73, 1], [84, 14]), hoja([52, 8], [48, 24]), hoja([69, 8], [74, 24])];

const RAYOS = Array.from({ length: 12 }, (_, i) => i * 30);

// El mismo huerequeque volando: alas abiertas y patas hacia atrás
const HuerequequeVolando = () => (
  <g>
    <g className="playa-ala" opacity="0.85">
      <path d="M3.5-11Q4-19-1-24-3.5-17-3-10.5z" fill="#6E5A3E" />
    </g>
    <path d="M-6-9-13.5-7.6M-6-8.4-13-6.6" fill="none" stroke="#B8AE3C" strokeWidth="0.8" strokeLinecap="round" />
    <path d="M-10-9.4Q-5-12.6 0-12.4 5-12.4 6-11.4 4-7.6-1-7.6-6-7.6-10-9.4z" fill="#B39A79" />
    <path d="M5.6-10.6Q3.6-7.6-1-7.6-4-7.6-6.6-8.2 0-8.4 5.6-10.6z" fill="#F7F1E4" />
    <path d="M4-11.2 9-13" stroke="#C4AE90" strokeWidth="2.8" strokeLinecap="round" />
    <path d="M11.6-14.4 15-13.2 11.6-12.4z" fill="#22262A" />
    <circle cx="9.8" cy="-13.5" r="2.5" fill="#C4AE90" />
    <path d="M7.3-14Q9-16 11.8-14.9" fill="none" stroke="#FFFFFF" strokeWidth="0.8" strokeLinecap="round" />
    <circle cx="10.4" cy="-13.3" r="0.95" fill="#FFD62E" />
    <circle cx="10.5" cy="-13.3" r="0.45" fill="#15191C" />
    {/* Ala de este lado: puntas oscuras con mancha blanca */}
    <g className="playa-ala">
      <path d="M2.5-11Q0-20-8-25-8-17-5.5-10z" fill="#9C8463" />
      <path d="M-3.4-21.6Q-5.6-23.8-8-25-8-21-7.2-16.6-5.6-19.6-3.4-21.6z" fill="#3A3128" />
      <path d="M-3.2-19.4-6.6-15.4" stroke="#FFFFFF" strokeWidth="1" strokeLinecap="round" />
    </g>
  </g>
);

const ESTRELLAS: [number, number, number][] = [
  [42, -2, 0.7], [49, 8, 0.45], [38, 12, 0.5], [86, -3, 0.6], [94, 7, 0.75], [104, -1, 0.5],
  [113, 9, 0.65], [108, 15, 0.4], [88, 15, 0.45], [14, 17, 0.5], [46, 22, 0.45], [78, 24, 0.5], [117, 1, 0.45],
];

// Cada persona sale en su propio momento del bucle, bien repartidas y sin
// mover a las que ya estaban cuando llega otra
const TURNOS = [0, 6, 3, 9, 1, 7, 4, 10, 2, 8, 5, 11];
const QUIETO_X = [42, 26, 72, 80, 34, 50, 18, 66, 10, 46, 76, 30];
const BUCLE = { normal: 7, corriendo: 3.6, noche: 10 };

// El origen (0,0) está en sus pies
const Persona = ({
  k,
  noche,
  corriendo,
  inicio,
}: {
  k: number;
  noche: boolean;
  corriendo: boolean;
  inicio: number;
}) => {
  // Se decide al llegar: espera a que le toque su turno para entrar caminando
  const [espera] = useState(() => {
    const bucle = corriendo ? BUCLE.corriendo : noche ? BUCLE.noche : BUCLE.normal;
    const turno = (TURNOS[k] / TURNOS.length) * bucle;
    const pasado = (performance.now() - inicio) / 1000;
    return (((turno - pasado) % bucle) + bucle) % bucle;
  });
  return (
    <g
      className={noche ? "playa-persona-sale text-[#F3F6FF]" : cn("playa-persona text-foreground", corriendo && "playa-persona-corre")}
      style={
        {
          "--quieto": `${QUIETO_X[k]}px`,
          "--fase": `${-k * 0.13}s`,
          animationDelay: `${espera.toFixed(2)}s`,
        } as React.CSSProperties
      }
    >
      {corriendo ? (
        <>
          {/* Polvo que levanta y gotas de sudor */}
          <g fill="#D9B777">
            <circle className="playa-polvo" cx="-5" cy="-1" r="1.6" />
            <circle className="playa-polvo playa-polvo-2" cx="-8" cy="-1.4" r="1.2" />
          </g>
          <g fill="#3FA7DB">
            <circle className="playa-sudor" cx="-2.6" cy="-18" r="0.8" />
            <circle className="playa-sudor playa-sudor-2" cx="-3.2" cy="-15.4" r="0.65" />
          </g>
          {/* Cuerpo echado hacia adelante, brazos y piernas doblados */}
          <g className="playa-paso fill-none stroke-current" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <g transform="translate(0 -7.4)">
              <path className="playa-pierna" d="M0 0 1.4 3.6-0.6 7" />
              <path className="playa-pierna playa-contra" d="M0 0 1.4 3.6-0.6 7" />
            </g>
            <path d="M0-7.4 2-13.2" strokeWidth="3" />
            <g transform="translate(1.9 -12.8)" strokeWidth="1.8">
              <path className="playa-brazo" d="M0 0-0.8 3.2 2.4 4" />
              <path className="playa-brazo playa-contra" d="M0 0-0.8 3.2 2.4 4" />
            </g>
            <circle cx="3.4" cy="-17" r="2.7" className="fill-current stroke-none" />
          </g>
        </>
      ) : (
        <g className="playa-paso fill-none stroke-current" strokeWidth="2.2" strokeLinecap="round">
          <g transform="translate(0 -7)">
            <path className="playa-pierna" d="M0 0V7" />
            <path className="playa-pierna playa-contra" d="M0 0V7" />
          </g>
          <path d="M0-7V-13" strokeWidth="3" />
          <g transform="translate(0 -12.5)">
            <path className="playa-brazo" d="M0 0V5.5" strokeWidth="1.8" />
            <path className="playa-brazo playa-contra" d="M0 0V5.5" strokeWidth="1.8" />
          </g>
          <circle cx="0.4" cy="-17" r="2.7" className="fill-current stroke-none" />
        </g>
      )}
    </g>
  );
};

export const EscenaPlaya = ({
  className,
  noche = false,
  corriendo = false,
  personas,
}: {
  className?: string;
  noche?: boolean;
  corriendo?: boolean;
  /** Cuántas personas caminan, corren o salen */
  personas: number;
}) => {
  const id = useId();
  const [inicio] = useState(() => performance.now());
  return (
    <svg
      // De noche hay más cielo, para que la palmera se vea completa
      viewBox={noche ? "0 -18 120 78" : "0 -12 120 72"}
      aria-hidden="true"
      className={cn(
        "overflow-hidden",
        // De día se funde con el recuadro; de noche el difuminado es muy leve
        noche
          ? "[mask-composite:intersect] [mask-image:linear-gradient(to_right,transparent,black_6%),linear-gradient(to_bottom,transparent,black_8%)]"
          : "[mask-image:linear-gradient(to_right,transparent,black_14%)]",
        className
      )}
    >
      <defs>
        <radialGradient id={`${id}sol`} cx="38%" cy="32%" r="75%">
          <stop offset="0" stopColor="#FFF06A" />
          <stop offset="0.55" stopColor="#FFCB2E" />
          <stop offset="1" stopColor="#F99B1C" />
        </radialGradient>
        <linearGradient id={`${id}tronco`} x1="0" x2="1">
          <stop offset="0" stopColor="#B98A5A" />
          <stop offset="1" stopColor="#7A5232" />
        </linearGradient>
        <linearGradient id={`${id}cielo`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#A9DDF0" stopOpacity="0" />
          <stop offset="1" stopColor="#A9DDF0" />
        </linearGradient>
        <linearGradient id={`${id}noche`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#101F45" />
          <stop offset="1" stopColor="#3A5A94" />
        </linearGradient>
        <radialGradient id={`${id}luna`} cx="40%" cy="35%" r="75%">
          <stop offset="0" stopColor="#FFFDF0" />
          <stop offset="1" stopColor="#F2E2A6" />
        </radialGradient>
      </defs>

      {!noche && (
        <>
      {/* Cielo: se desvanece hacia arriba y deja ver la espuma */}
      <rect y="-6" width="120" height="46" fill={`url(#${id}cielo)`} />

      {/* Sol con rayos */}
      <g transform="translate(25 4)">
        <g className="playa-rayos" fill="#FDB022">
          {RAYOS.map((a) => (
            <path key={a} d="M-1.7-7.4 0-11.6 1.7-7.4z" transform={`rotate(${a})`} />
          ))}
        </g>
        <circle r="6.6" fill={`url(#${id}sol)`} />
      </g>
        </>
      )}
      {noche && (
        <>
          <rect y="-18" width="120" height="60" fill={`url(#${id}noche)`} />
          {ESTRELLAS.map(([x, y, r], i) => (
            <circle
              key={i}
              className="playa-estrella"
              style={{ animationDelay: `${-(i % 5) * 0.7}s` }}
              cx={x}
              cy={y}
              r={r}
              fill="#FFFBE6"
            />
          ))}
          {/* Luna llena con halo */}
          <circle cx="27" cy="6" r="10" fill="#FFF3C4" opacity="0.16" />
          <circle cx="27" cy="6" r="6.4" fill={`url(#${id}luna)`} />
          <g fill="#D9CB94" opacity="0.75">
            <circle cx="25" cy="4.4" r="1.3" />
            <circle cx="29.4" cy="6.8" r="1.6" />
            <circle cx="25.8" cy="9.2" r="0.9" />
            <circle cx="28.4" cy="2.4" r="0.7" />
          </g>
        </>
      )}

      <MarYArena noche={noche} />

      {/* Palmera: sombra, hojas de atrás, tronco con anillos, hojas de delante y cocos */}
      <ellipse cx="59" cy="49" rx="9" ry="1.3" fill="#B98F52" opacity={noche ? 0.2 : 0.5} />
      <g className="playa-hojas" fill="none" strokeLinecap="round" opacity={noche ? 0.75 : 1}>
        {ATRAS.map((h) => (
          <g key={h.nervio} stroke="#1F6B3A">
            <path d={h.hojitas} strokeWidth="1" />
            <path d={h.nervio} strokeWidth="1" />
          </g>
        ))}
      </g>
      <path d="M54.2 49C57 38 59 26 58.6 12.5L61.4 12.5C62.6 26 61.6 38 60.2 49Q57 50 54.2 49z" fill={`url(#${id}tronco)`} />
      <path
        d="M55.2 45.5q2.8 1.2 5.4.2M56.1 41.5q2.6 1.1 5 .2M57 37.5q2.2 1 4.4.2M57.7 33.5q2 .9 4 .2M58.2 29.5q1.8.8 3.7.2M58.5 25.5q1.7.7 3.4.1M58.7 21.5q1.5.6 3.1.1"
        fill="none"
        stroke="#5F3E24"
        strokeWidth="0.6"
      />
      <g className="playa-hojas" fill="none" strokeLinecap="round" opacity={noche ? 0.75 : 1}>
        {DELANTE.map((h) => (
          <g key={h.nervio}>
            <path d={h.hojitas} stroke="#2F9A4C" strokeWidth="1" />
            <path d={h.nervio} stroke="#8CCB5E" strokeWidth="0.8" />
          </g>
        ))}
        <g fill="#6B4226" stroke="none">
          <circle cx="58.2" cy="14.6" r="1.9" />
          <circle cx="61.9" cy="14.8" r="1.9" />
          <circle cx="60" cy="16.6" r="1.9" fill="#80512F" />
        </g>
      </g>

      {/* Carpa: interior y lona izquierda, detrás de la persona */}
      <path d="M95 20 79 52M112 24 119.5 51" stroke="#8A8F8F" strokeWidth="0.5" />
      <path d="M95 20 106.5 49.5H83.5z" fill={noche ? "#FFC95C" : "#7A3E1D"} />
      {noche && <path d="M84 49.5H106.5L99 56H74z" fill="#FFC95C" opacity="0.35" />}
      <path d="M95 20 83.5 49.5H87.5Q93 37 95 20z" fill={noche ? "#B5622B" : "#F08A3C"} />

      {/* Tantas como indique el recuadro; con 0, ninguna */}
      {Array.from({ length: Math.min(personas, TURNOS.length) }, (_, k) => (
        <Persona key={k} k={k} noche={noche} corriendo={corriendo} inicio={inicio} />
      ))}

      {/* Lona derecha y costado: tapan a la persona cuando ya entró */}
      <path d="M95 20 112 24 118 50H106z" fill={noche ? "#9A4719" : "#D9631E"} />
      <path d="M95 20Q97 38 101 50H106.7z" fill={noche ? "#C97A3E" : "#F9A35A"} />
      <path d="M95 20 112 24" stroke="#B64C12" strokeWidth="0.8" strokeLinecap="round" />

      {/* En primer plano, sobre la arena */}
      {noche ? (
        <g className="playa-ave-vuela">
          <Huerequeque className="playa-ave-parada" sombra="#4A4650" />
          <g className="playa-ave-volando">
            <HuerequequeVolando />
          </g>
        </g>
      ) : (
        <Huerequeque className={cn("playa-ave", corriendo ? "playa-ave-rapida" : "playa-ave-corre")} />
      )}
      <Demas cantidad={personas - TURNOS.length} x={99} y={-5} />
    </svg>
  );
};
