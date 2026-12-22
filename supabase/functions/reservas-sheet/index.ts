// Edge Function: reservas del Sheet para vincular una lista de Eventos.
// Lee la hoja de reservas por el puente de Apps Script de solo lectura del
// Dashboard de reservas (las mismas credenciales: secretos SHEET_URL y
// SHEET_CLAVE de esta función). La clave nunca llega al navegador.
// Devuelve solo las reservas Pagadas que están en curso o llegan hasta mañana,
// con lo justo para recibir al grupo: sin montos, pagos ni celulares.
// Si se envían documentos (DNI de la lista, DNI del responsable o RUC), marca
// las reservas que los tienen en su fila (por_documento). Los DNI y RUC del
// Sheet no se devuelven: la comparación se hace aquí.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

type Valor = string | number | boolean;
type Hoja = { encabezados: string[]; filas: Valor[][] };

export type ReservaSheet = {
  id: string;
  cliente: string; // nombre del contacto o, si no hay, la institución
  nombre: string;
  institucion: string;
  sede: string;
  ingreso: string; // AAAA-MM-DD
  salida: string; // AAAA-MM-DD o vacío
  asistentes: number | null;
  alojamientos: string[]; // Reserva_Detalle, categoría Alojamiento
  por_documento: boolean; // la fila tiene alguno de los documentos enviados
};

// DNI (8 dígitos) y RUC (11) de cualquier celda de la fila, sin importar el
// nombre de la columna, aunque vayan con texto ("DNI: 10433207",
// "10433207 / Juan"). Un RUC 10 (persona natural) lleva el DNI dentro.
// Los celulares (9 dígitos) y las fechas no calzan.
const documentosDeFila = (f: Valor[]): Set<string> => {
  const docs = new Set<string>();
  for (const v of f) {
    if (typeof v === "number") {
      // Excel pierde el 0 inicial del DNI: 01234567 -> 1234567
      const t = String(v);
      if (/^\d{7,8}$/.test(t)) docs.add(t.padStart(8, "0"));
      else if (/^\d{11}$/.test(t)) docs.add(t);
    } else {
      for (const m of String(v ?? "").matchAll(/(?<!\d)(\d{8}|\d{11})(?!\d)/g)) docs.add(m[1]);
    }
  }
  for (const d of [...docs]) if (d.length === 11 && d.startsWith("10")) docs.add(d.slice(2, 10));
  return docs;
};

const NO_VIGENTES = ["anulado", "anulada", "vencido", "vencida"];
// Igual que el Dashboard de reservas: "SIN CONTACTO" = se usa la institución
const SIN_NOMBRE = /^\s*sin\s+contacto\s*$/i;
const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;

const hoyLima = () => new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10);
const sumarDias = (iso: string, n: number) =>
  new Date(Date.parse(iso + "T00:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);

// Lo leído se guarda un minuto, para no llamar a Google con cada lista
let guardada: { hasta: number; hojas: Record<string, Hoja> } | null = null;

async function leerHojas(): Promise<Record<string, Hoja>> {
  if (guardada && Date.now() < guardada.hasta) return guardada.hojas;
  const url = Deno.env.get("SHEET_URL");
  const clave = Deno.env.get("SHEET_CLAVE");
  if (!url || !clave) {
    throw new Error("La hoja de reservas no está conectada (faltan los secretos SHEET_URL y SHEET_CLAVE).");
  }
  let r: Response;
  try {
    r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clave, accion: "leer", hojas: ["Reservas", "Reserva_Detalle"] }),
      redirect: "follow",
      signal: AbortSignal.timeout(45_000),
    });
  } catch (e) {
    throw new Error(
      (e as Error).name === "TimeoutError"
        ? "Google no respondió a tiempo."
        : "No se pudo comunicar con Google."
    );
  }
  let cuerpo: { ok?: boolean; mensaje?: string; hojas?: Record<string, Hoja> };
  try {
    cuerpo = await r.json();
  } catch {
    throw new Error(`El puente de la hoja no respondió como se esperaba (HTTP ${r.status}).`);
  }
  if (!cuerpo.ok || !cuerpo.hojas) throw new Error(cuerpo.mensaje || "El puente de la hoja devolvió un error.");
  guardada = { hasta: Date.now() + 60_000, hojas: cuerpo.hojas };
  return cuerpo.hojas;
}

function reservasDeHoy(
  reservas: Hoja,
  detalle: Hoja | undefined,
  hoy: string,
  buscados: Set<string>
): ReservaSheet[] {
  const col = (n: string) => reservas.encabezados.indexOf(n);
  const c = {
    id: col("ID_Reserva"),
    ingreso: col("Fecha Inicio"),
    salida: col("Fecha Final"),
    nombre: col("Nombres y Apellidos"),
    institucion: col("Institución"),
    estado: col("Estado"),
    sede: col("Sede"),
    asistentes: col("Asistentes"),
  };
  if (c.id < 0 || c.ingreso < 0 || c.estado < 0) {
    throw new Error("A la hoja Reservas le faltan columnas (ID_Reserva, Fecha Inicio o Estado).");
  }
  const texto = (f: Valor[], i: number) => (i >= 0 ? String(f[i] ?? "").trim() : "");

  // Alojamientos de cada reserva (sin los anulados o vencidos)
  const alojamientos = new Map<string, string[]>();
  if (detalle) {
    const d = (n: string) => detalle.encabezados.indexOf(n);
    for (const f of detalle.filas) {
      if (String(f[d("Categoría")] ?? "").trim().toLowerCase() !== "alojamiento") continue;
      if (NO_VIGENTES.includes(String(f[d("Estado")] ?? "").trim().toLowerCase())) continue;
      const concepto = String(f[d("Concepto")] ?? "").trim();
      if (!concepto) continue;
      const id = String(f[d("ID_Reserva")]);
      const lista = alojamientos.get(id) ?? [];
      if (!lista.includes(concepto)) lista.push(concepto);
      alojamientos.set(id, lista);
    }
  }

  const manana = sumarDias(hoy, 1);
  const out: ReservaSheet[] = [];
  for (const f of reservas.filas) {
    if (texto(f, c.estado).toLowerCase() !== "pagado") continue;
    const ingreso = texto(f, c.ingreso).slice(0, 10);
    if (!RE_FECHA.test(ingreso)) continue;
    let salida = texto(f, c.salida).slice(0, 10);
    if (!RE_FECHA.test(salida)) salida = "";
    // En curso (ya llegaron y no se fueron) o llegan hoy o mañana
    if (ingreso > manana || (salida || ingreso) < hoy) continue;

    const nombre = texto(f, c.nombre);
    const institucion = texto(f, c.institucion);
    const asistentes = Number(texto(f, c.asistentes));
    const id = String(f[c.id]);
    out.push({
      id,
      cliente: (nombre && !SIN_NOMBRE.test(nombre) ? nombre : "") || institucion || nombre || "Sin nombre",
      nombre: SIN_NOMBRE.test(nombre) ? "" : nombre,
      institucion,
      sede: texto(f, c.sede),
      ingreso,
      salida,
      asistentes: Number.isFinite(asistentes) && asistentes > 0 ? Math.round(asistentes) : null,
      alojamientos: alojamientos.get(id) ?? [],
      por_documento: buscados.size > 0 && [...documentosDeFila(f)].some((d) => buscados.has(d)),
    });
  }
  return out.sort((a, b) => a.ingreso.localeCompare(b.ingreso) || a.cliente.localeCompare(b.cliente, "es"));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );

  // Solo cuentas de Eventos (usuario) o el administrador
  const token = req.headers.get("Authorization")?.replace("Bearer ", "") ?? "";
  const { data: { user } } = await admin.auth.getUser(token);
  if (!user) return reply({ error: "Sesión no válida" }, 401);
  const { data: perfil } = await admin.from("profiles").select("roles").eq("id", user.id).maybeSingle();
  const roles: string[] = perfil?.roles ?? [];
  if (!roles.includes("admin") && !roles.includes("usuario")) {
    return reply({ error: "Esta cuenta no usa el módulo de Eventos" }, 403);
  }

  // Documentos a buscar: solo DNI (8) o RUC (11), hasta 2000
  let buscados = new Set<string>();
  try {
    const body = await req.json();
    if (Array.isArray(body?.documentos)) {
      buscados = new Set(
        body.documentos
          .map((d: unknown) => String(d ?? "").replace(/\D/g, ""))
          .filter((d: string) => /^(\d{8}|\d{11})$/.test(d))
          .slice(0, 2000)
      );
    }
  } catch {
    // sin cuerpo: no se buscan documentos
  }

  try {
    const hojas = await leerHojas();
    if (!hojas.Reservas) throw new Error("El puente no devolvió la hoja Reservas.");
    const hoy = hoyLima();
    return reply({ ok: true, hoy, reservas: reservasDeHoy(hojas.Reservas, hojas.Reserva_Detalle, hoy, buscados) });
  } catch (e) {
    console.error(e);
    return reply({ ok: false, error: (e as Error).message });
  }
});
