// ================== Reservas del Sheet ==================
// Las reservas Pagadas en curso o que llegan hasta mañana, leídas de la hoja
// de reservas por la Edge Function reservas-sheet (el mismo puente de solo
// lectura del Dashboard de reservas). Al registrar el primer DNI de una lista
// se vincula su reserva: la lista toma las fechas, el destino y el cupo.

import { supabase } from "@/integrations/client";
import type { Bungalow, Centro, Lugar } from "@/lib/estadia";

export type ReservaSheet = {
  id: string;
  cliente: string; // contacto o, si no hay, la institución
  nombre: string;
  institucion: string;
  sede: string;
  ingreso: string; // AAAA-MM-DD
  salida: string; // AAAA-MM-DD o vacío
  asistentes: number | null;
  alojamientos: string[];
};

// Lo que se guarda en la lista (scan_lists.reserva) al vincularla
export type ReservaLista = ReservaSheet & {
  bungalow_ids: string[]; // bungalows de Eventos de la reserva (vacío = todos los del lugar)
  sin_ubicar: string[]; // alojamientos del Sheet que no se encontraron en Eventos
};

export const cargarReservas = async (): Promise<{ hoy: string; reservas: ReservaSheet[] }> => {
  const { data, error } = await supabase.functions.invoke("reservas-sheet", { body: {} });
  if (error) throw new Error(error.message);
  if (!data?.ok) throw new Error(data?.error ?? "No se pudo leer la hoja de reservas");
  return { hoy: data.hoy, reservas: data.reservas ?? [] };
};

// ---------- Nombres ----------
const CONECTORES = new Set(["de", "del", "la", "las", "los", "el", "y", "e", "en", "para"]);

const palabras = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ\s]/g, " ")
    .split(/\s+/)
    .filter((p) => p.length > 1 && !CONECTORES.has(p));

// "Playa Sur 3" = "PLAYA SUR 3" = "playasur3" (con números y sin quitar palabras)
const compacto = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ]/g, "");

// Todas las palabras del nombre más corto están en el otro
const coinciden = (a: string, b: string) => {
  const pa = palabras(a);
  const pb = palabras(b);
  if (!pa.length || !pb.length) return false;
  const [corto, largo] = pa.length <= pb.length ? [pa, new Set(pb)] : [pb, new Set(pa)];
  return corto.every((p) => largo.has(p));
};

// Reservas que corresponden al título de la lista (institución o contacto)
export const buscarReservas = (titulo: string, reservas: ReservaSheet[]) =>
  titulo.trim()
    ? reservas.filter(
        (r) =>
          (r.institucion && coinciden(titulo, r.institucion)) ||
          (r.nombre && coinciden(titulo, r.nombre)) ||
          coinciden(titulo, r.cliente)
      )
    : [];

// ---------- Destino en Eventos ----------
// Sede → centro; alojamientos → lugar y bungalows. "PLAYA SUR TOTAL" es el
// lugar completo; "Playa Sur 3" es un bungalow.
export const destinoDeReserva = (
  r: ReservaSheet,
  centros: Centro[],
  lugares: Lugar[],
  bungalows: Bungalow[]
): { centro_id: string | null; lugar_id: string | null; bungalow_ids: string[]; sin_ubicar: string[] } => {
  const centro =
    centros.find((c) => compacto(c.nombre) === compacto(r.sede)) ??
    (r.sede ? centros.find((c) => coinciden(c.nombre, r.sede)) : undefined) ??
    null;
  const lugaresCentro = centro ? lugares.filter((l) => l.centro_id === centro.id) : lugares;
  const idsLugares = new Set(lugaresCentro.map((l) => l.id));
  const bungalowsCentro = bungalows.filter((b) => idsLugares.has(b.lugar_id));

  const votos = new Map<string, number>(); // lugar → alojamientos que caen en él
  const completos = new Set<string>(); // lugares reservados enteros
  const elegidos = new Set<string>();
  const sin_ubicar: string[] = [];

  for (const a of r.alojamientos) {
    const base = a.replace(/\s+total(\s+sin\s+cons\.?)?\s*$/i, "");
    const lugar = lugaresCentro.find((l) => compacto(l.nombre) === compacto(base));
    if (lugar) {
      votos.set(lugar.id, (votos.get(lugar.id) ?? 0) + 1);
      completos.add(lugar.id);
      continue;
    }
    const bungalow = bungalowsCentro.find((b) => compacto(b.nombre) === compacto(a));
    if (bungalow) {
      votos.set(bungalow.lugar_id, (votos.get(bungalow.lugar_id) ?? 0) + 1);
      elegidos.add(bungalow.id);
      continue;
    }
    sin_ubicar.push(a);
  }

  // El lugar con más alojamientos de la reserva
  const lugar_id = [...votos.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const lugar = lugares.find((l) => l.id === lugar_id);
  // Otros lugares de la reserva: se anotan para verlos en la lista
  for (const [id] of votos) {
    if (id !== lugar_id) {
      const otro = lugares.find((l) => l.id === id);
      if (otro) sin_ubicar.push(`${otro.nombre} (otro lugar)`);
    }
  }

  return {
    centro_id: centro?.id ?? lugar?.centro_id ?? null,
    lugar_id,
    // Lugar completo: todos sus bungalows; si no, solo los de la reserva
    bungalow_ids:
      lugar_id && !completos.has(lugar_id)
        ? [...elegidos].filter((id) => bungalows.find((b) => b.id === id)?.lugar_id === lugar_id)
        : [],
    sin_ubicar,
  };
};

export const fechaCorta = (ymd: string) => (ymd ? `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}` : "");
