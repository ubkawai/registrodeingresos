// ================== Feriados nacionales del Perú ==================
// Los 16 feriados del D. Leg. 713 y sus modificaciones (incluye 7 de junio,
// 23 de julio, 6 de agosto y 9 de diciembre). Jueves y Viernes Santo dependen
// de la Pascua. Si el Gobierno cambia fechas o decreta otro feriado, se
// actualiza aquí. Los días no laborables (sector público) no se incluyen.

const FIJOS: [mes: number, dia: number, nombre: string][] = [
  [1, 1, "Año Nuevo"],
  [5, 1, "Día del Trabajo"],
  [6, 7, "Batalla de Arica y Día de la Bandera"],
  [6, 29, "San Pedro y San Pablo"],
  [7, 23, "Día de la Fuerza Aérea del Perú"],
  [7, 28, "Fiestas Patrias"],
  [7, 29, "Fiestas Patrias"],
  [8, 6, "Batalla de Junín"],
  [8, 30, "Santa Rosa de Lima"],
  [10, 8, "Combate de Angamos"],
  [11, 1, "Día de Todos los Santos"],
  [12, 8, "Inmaculada Concepción"],
  [12, 9, "Batalla de Ayacucho"],
  [12, 25, "Navidad"],
];

const ymd = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

// Domingo de Pascua (algoritmo de Meeus/Jones/Butcher)
const pascua = (y: number) => {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(y, mes - 1, dia));
};

const cache = new Map<number, Map<string, string>>();

// Feriados del año: "aaaa-mm-dd" -> nombre
export const feriadosDelAnio = (y: number): Map<string, string> => {
  const guardado = cache.get(y);
  if (guardado) return guardado;
  const res = new Map<string, string>(FIJOS.map(([m, d, n]) => [ymd(y, m, d), n]));
  const p = pascua(y).getTime();
  for (const [dias, nombre] of [
    [-3, "Jueves Santo"],
    [-2, "Viernes Santo"],
  ] as const) {
    const f = new Date(p + dias * 86_400_000);
    res.set(ymd(f.getUTCFullYear(), f.getUTCMonth() + 1, f.getUTCDate()), nombre);
  }
  cache.set(y, res);
  return res;
};

// Nombre del feriado de esa fecha ("aaaa-mm-dd"), o undefined
export const feriado = (fecha: string): string | undefined =>
  feriadosDelAnio(Number(fecha.slice(0, 4))).get(fecha);
