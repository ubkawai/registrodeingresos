import { useId } from "react";

// Dibujos que comparten las escenas de Hoy (EscenaPlaya y EscenaGlorieta)

const n = (v: number) => v.toFixed(1);

// Olas que rompen: una cresta cada 40 unidades; se desplazan 40 y el bucle calza
const OLAS = [-40, 0, 40, 80, 120];
const ola = (x: number) =>
  `M${x} 50V45C${x + 8} 44.5 ${x + 13} 36 ${x + 21} 34.5C${x + 27} 33.6 ${x + 31} 37 ${x + 29.5} 40.5C${x + 28} 38.4 ${x + 24.5} 39.4 ${x + 25.5} 42.2C${x + 27} 45 ${x + 34} 45 ${x + 40} 45V50z`;
const espuma = (x: number) =>
  `M${x + 11} 39.6C${x + 14} 36.4 ${x + 17} 35 ${x + 21} 34.5C${x + 27} 33.6 ${x + 31} 37 ${x + 29.5} 40.5C${x + 28.6} 37.4 ${x + 25.5} 36.4 ${x + 21.5} 36.6C${x + 17.5} 36.8 ${x + 14.5} 37.8 ${x + 11} 39.6z`;

// Granos de arena repartidos de forma fija (siempre el mismo dibujo)
const GRANOS = Array.from({ length: 110 }, (_, i) => {
  const azar = (k: number) => {
    const v = Math.sin((i + 1) * k) * 43758.5453;
    return v - Math.floor(v);
  };
  return {
    x: 8 + azar(12.9898) * 112,
    y: 49.5 + azar(78.233) * 10,
    r: 0.18 + azar(37.719) * 0.24,
    color: ["#B98F52", "#FFF6DF", "#A67C43", "#D8B273"][i % 4],
  };
});

// Huerequeque (Burhinus superciliaris), mirando a la derecha; (0,0) = sus patas
export const Huerequeque = ({ className, sombra = "#D0AE72" }: { className: string; sombra?: string }) => (
  <g className={className}>
    <ellipse cx="-0.5" cy="0.3" rx="5" ry="0.8" fill={sombra} />
    <g fill="none" stroke="#A39A2E" strokeWidth="0.9" strokeLinecap="round" strokeLinejoin="round">
      <g transform="translate(-1.6 -7)">
        <path className="playa-pata" d="M0 0 -0.6 3.4 0 7H1.6" />
      </g>
      <g transform="translate(0.4 -7)">
        <path className="playa-pata playa-pata-2" d="M0 0 -0.6 3.4 0 7H1.6" />
      </g>
    </g>
    {/* Cuerpo, vientre claro y ala con vetas */}
    <path d="M-9.5-7.6Q-5.5-13 0-13 4.4-13 4.4-10 3.8-6.2-1-6-5.6-6-9.5-7.6z" fill="#A58C6C" />
    <path d="M4.2-9.6Q3.6-6.2-1-6-4-6-6.6-6.7-1.5-7 4.2-9.6z" fill="#F7F1E4" />
    <path d="M-9-7.8Q-5-11.6 1-11.4-1.5-8-9-7.8z" fill="#86704F" />
    <path d="M-6.6-8.6-1-10.6M-4.4-8.4 0-10.2" fill="none" stroke="#D9C9AB" strokeWidth="0.5" strokeLinecap="round" />
    <g className="playa-ave-cabeza">
      <path d="M2.6-10.6Q4.2-13 4.4-15.8" fill="none" stroke="#B7A082" strokeWidth="3" strokeLinecap="round" />
      <path d="M7-17.2 10.4-16 7-15.2z" fill="#22262A" />
      <path d="M6.6-17.2 8.2-16.7V-15.5L6.6-15.2z" fill="#D8C23A" />
      <circle cx="5" cy="-16.6" r="2.7" fill="#B7A082" />
      {/* Raya negra y ceja blanca */}
      <path d="M2.3-17.4Q4-19.6 7-18.4" fill="none" stroke="#22262A" strokeWidth="0.9" strokeLinecap="round" />
      <path d="M2.5-16.6Q4.2-18.6 7.2-17.5" fill="none" stroke="#FFFFFF" strokeWidth="0.8" strokeLinecap="round" />
      <circle cx="5.6" cy="-16.4" r="1.05" fill="#FFD62E" />
      <circle cx="5.7" cy="-16.4" r="0.5" fill="#15191C" />
    </g>
  </g>
);

export const MarYArena = ({ noche = false }: { noche?: boolean }) => {
  const id = useId();
  return (
    <>
      <defs>
        <linearGradient id={`${id}mar`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={noche ? "#1B5480" : "#1F86B5"} />
          <stop offset="1" stopColor={noche ? "#2F86A6" : "#6CCBD6"} />
        </linearGradient>
        <linearGradient id={`${id}ola`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={noche ? "#2F93B5" : "#3FB2CC"} />
          <stop offset="1" stopColor={noche ? "#1A5C88" : "#1E84AE"} />
        </linearGradient>
        <linearGradient id={`${id}arena`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#CDA869" />
          <stop offset="0.2" stopColor="#EBCF98" />
          <stop offset="0.6" stopColor="#F3DDAF" />
          <stop offset="1" stopColor="#DDB878" />
        </linearGradient>
      </defs>

      {/* Mar: fondo, olas lejanas y olas que rompen con espuma */}
      <rect y="38" width="120" height="13" fill={`url(#${id}mar)`} />
      <path d="M8 40h9M38 39.4h7M70 40h10M100 39.4h8" stroke="#BDE9EE" strokeWidth="0.5" strokeLinecap="round" opacity="0.8" />
      <g className="playa-ola playa-ola-lejos" opacity="0.55">
        {OLAS.map((x) => (
          <g key={x} transform="translate(17 1.5) scale(1 0.92)">
            <path d={ola(x)} fill="#2C9AC0" />
            <path d={espuma(x)} fill="#DDF5F7" />
          </g>
        ))}
      </g>
      <g className="playa-ola">
        {OLAS.map((x) => (
          <g key={x} transform="translate(0 -20) scale(1 1.46)">
            <path d={ola(x)} fill={`url(#${id}ola)`} />
            <path
              d={`M${x + 12} 43.5Q${x + 16} 39.5 ${x + 21} 38.6M${x + 16} 44Q${x + 18.5} 41.4 ${x + 22.5} 40.8`}
              fill="none"
              stroke="#9FE0E8"
              strokeWidth="0.6"
              strokeLinecap="round"
            />
            <path d={espuma(x)} fill="#FFFFFF" />
            <g fill="#FFFFFF">
              <circle cx={x + 31.6} cy="36.6" r="0.6" />
              <circle cx={x + 32.8} cy="38.8" r="0.45" />
              <circle cx={x + 29.6} cy="34" r="0.4" />
            </g>
          </g>
        ))}
      </g>

      {/* Arena: orilla mojada, ondas que deja el viento y granos */}
      <path d="M0 50.5C14 47.6 26 46.6 40 46.9S70 46 86 46.6 108 46.4 120 46.8V60H0z" fill={`url(#${id}arena)`} />
      <path
        className="playa-orilla"
        d="M0 50.2C10 47.4 17 48.6 25 46.9S41 47.8 50 46.6 66 47.2 75 46 92 47.2 101 46.2 113 47 120 46.4"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.9"
      />
      <path
        d="M14 54.2q7-1.8 14-.2t13-.4M48 52.4q8-1.6 15 0t13-.4M70 56.2q9-1.8 17 0t15-.4M94 53.2q6-1.2 12 0t10-.2M24 58.2q9-1.6 18 0t16-.4"
        fill="none"
        stroke="#C59C5C"
        strokeWidth="0.5"
        strokeLinecap="round"
        opacity="0.75"
      />
      {GRANOS.map((g, i) => (
        <circle key={i} cx={n(g.x)} cy={n(g.y)} r={g.r.toFixed(2)} fill={g.color} />
      ))}
      {/* Concha y estrella de mar */}
      <path d="M72 58.4a2 2 0 0 1 4 0l-2 1z" fill="#F7E3DA" stroke="#C98F7B" strokeWidth="0.3" />
      <path d="M88 54.2l.6 1.5 1.6.1-1.2 1 .4 1.6-1.4-.9-1.4.9.4-1.6-1.2-1 1.6-.1z" fill="#E2703A" />

      {/* De noche se oscurece solo la arena */}
      {noche && (
        <path d="M0 50.5C14 47.6 26 46.6 40 46.9S70 46 86 46.6 108 46.4 120 46.8V60H0z" fill="#0D1B40" opacity="0.5" />
      )}
    </>
  );
};

// Etiqueta "+3" cuando hay más personas de las que caben en la escena
export const Demas = ({ cantidad, x, y }: { cantidad: number; x: number; y: number }) =>
  cantidad > 0 ? (
    <g transform={`translate(${x} ${y})`}>
      <rect width="19" height="10" rx="5" fill="#FFFFFF" stroke="#7E4C22" strokeWidth="0.6" />
      <text x="9.5" y="7.4" textAnchor="middle" fontSize="7" fontWeight="700" fill="#3B2A1A">
        +{cantidad}
      </text>
    </g>
  ) : null;
