// ================== Reservas del Sheet ==================
// Las reservas Pagadas en curso o que llegan hasta mañana, leídas de la hoja
// de reservas por la Edge Function reservas-sheet (el mismo puente de solo
// lectura del Dashboard de reservas). Al registrar el primer DNI de una lista
// se vincula su reserva: la lista toma las fechas, el destino y el cupo.
// También se busca sola al subir la lista de invitados. Se reconoce por DNI o
// RUC (comparados en el servidor), por el título (institución, contacto o la
// razón social del RUC) o por el nombre del contacto entre los invitados.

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
  // Su fila del Sheet tiene alguno de los DNI o RUC buscados
  por_documento?: boolean;
};

// Lo que se guarda en la lista (scan_lists.reserva) al vincularla
export type ReservaLista = ReservaSheet & {
  // Lugares de Eventos que ocupa la reserva; el primero es el de la lista
  // (scan_lists.lugar_id). Las listas vinculadas antes no lo tienen.
  lugar_ids?: string[];
  // Bungalows de la reserva en los lugares que no se ocupan enteros (un lugar
  // sin bungalows aquí se ocupa completo)
  bungalow_ids: string[];
  sin_ubicar: string[]; // alojamientos del Sheet que no se encontraron en Eventos
};

export const cargarReservas = async (
  documentos: string[] = []
): Promise<{ hoy: string; reservas: ReservaSheet[] }> => {
  const { data, error } = await supabase.functions.invoke("reservas-sheet", {
    body: { documentos: [...new Set(documentos)].slice(0, 2000) },
  });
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

// Reservas que corresponden a la lista, de la señal más segura a la menos:
//  1. por DNI o RUC (por_documento, ya comparado en el servidor);
//  2. por título: el de la lista, la institución del Excel o la razón social
//     de su RUC, contra la institución o el contacto;
//  3. por el contacto de la reserva entre los invitados (nombre y apellido).
export type CriteriosReserva = {
  titulos: string[];
  personas?: string[];
};

const porTitulo = (titulo: string, r: ReservaSheet) =>
  !!titulo.trim() &&
  ((r.institucion && coinciden(titulo, r.institucion)) ||
    (r.nombre && coinciden(titulo, r.nombre)) ||
    coinciden(titulo, r.cliente));

export const buscarReservas = (c: CriteriosReserva | string, reservas: ReservaSheet[]) => {
  const { titulos, personas = [] } = typeof c === "string" ? { titulos: [c] } : c;

  const porDoc = reservas.filter((r) => r.por_documento);
  if (porDoc.length) return porDoc;

  const tits = titulos.filter((t) => t.trim());
  const porTit = reservas.filter((r) => tits.some((t) => porTitulo(t, r)));
  if (porTit.length) return porTit;

  // Solo nombres de al menos dos palabras, para no confundir "Ana" con otra Ana
  const conApellido = personas.filter((p) => palabras(p).length >= 2);
  return reservas.filter(
    (r) =>
      !!r.nombre && palabras(r.nombre).length >= 2 && conApellido.some((p) => coinciden(p, r.nombre))
  );
};

// ---------- Destino en Eventos ----------
// Sede → centro; alojamientos → lugar y bungalows. "PLAYA SUR TOTAL" es el
// lugar completo; "Playa Sur 3" es un bungalow.
export const destinoDeReserva = (
  r: ReservaSheet,
  centros: Centro[],
  lugares: Lugar[],
  bungalows: Bungalow[]
): {
  centro_id: string | null;
  lugar_id: string | null;
  lugar_ids: string[];
  bungalow_ids: string[];
  sin_ubicar: string[];
} => {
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

  // Todos los lugares de la reserva; primero el que tiene más alojamientos,
  // que es el lugar de la lista
  const lugar_ids = [...votos.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  const lugar_id = lugar_ids[0] ?? null;
  const lugar = lugares.find((l) => l.id === lugar_id);

  return {
    centro_id: centro?.id ?? lugar?.centro_id ?? null,
    lugar_id,
    lugar_ids,
    // Lugar completo: todos sus bungalows; si no, solo los de la reserva
    bungalow_ids: [...elegidos].filter(
      (id) => !completos.has(bungalows.find((b) => b.id === id)?.lugar_id ?? "")
    ),
    sin_ubicar,
  };
};

// Título del grupo: la institución si la tiene; si no, el contacto
export const tituloReserva = (r: { institucion: string; cliente: string }) =>
  r.institucion.trim() || r.cliente;

// Contacto, si es distinto del título (para mostrarlo debajo)
export const contactoReserva = (r: { institucion: string; nombre: string; cliente: string }) => {
  const contacto = r.nombre || r.cliente;
  return contacto && contacto !== tituloReserva(r) ? contacto : "";
};

export const fechaCorta = (ymd: string) => (ymd ? `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}` : "");
