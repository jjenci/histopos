import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { leerBboxEstricto } from "@/lib/core/bbox";
import { RE_AS_OF, fechaDeAsOf, fechaPostgres } from "@/lib/core/asOf";
import { decidirCapa, respuestaCapaBloqueada } from "@/lib/datos/licencia";
import { respuestaJson } from "@/lib/respuestaJson";
import { leerClave } from "@/lib/core/clave";
import { esPeticionGeneral } from "@/lib/core/peticionGeom";
import { AVISO_SIN_GEOMETRIA, OBJETOS_GEOMETRIA, conObjetoOpcional } from "@/lib/esquemaOpcional";
import { leerGeometriaGeneral } from "@/lib/territorios/geometria";
import { esIdCartografia } from "@/lib/core/cartografiaDominio";
import { lectorDeCartografia } from "@/lib/dominios/servidor";
import { creditoDeCapa, decidirCartografia } from "@/lib/territorios/creditoCapa";
import { conBdNoDisponible, esErrorTransitorioBd, respuestaNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

// ── El camino general (fase 3, S3) ───────────────────────────────────────────
// La geometría de un nivel bajo un ámbito en una cartografía: `lib/territorios/geometria.ts`.
// Los parámetros de `/api/ubicaciones` y `bbox`; nada de la forma vieja (`fuente`, `simplify`,
// `provincia`…): uno que sobra es un 400, no un parámetro que nadie lee. La tolerancia la decide
// el servidor (`lib/core/resolucion.ts`).
const QueryGeneral = z
  .object({
    // Tokens de `lib/core/clave` (`id:N`, `esquema:codigo`, `nivel:codigo`); se leen abajo.
    ambito: z.string().optional(),
    padre: z.string().optional(),
    // Un id de `geo.cartografia` (si no existe, 400: lo dice la BD) o el de la cartografía que aporta
    // un dominio (`<dominio>:<parámetro>`, `lib/core/cartografiaDominio.ts`; fase 3, C13).
    cartografia: z.string().refine(esIdCartografia, "cartografía: un id del catálogo o <dominio>:<parámetro>").optional(),
    asOf: z.string().regex(RE_AS_OF).optional(),
    // Profundidad declarada: país 0, subregión −1, región −2, el primer nivel bajo el país 1.
    nivel: z.string().regex(/^-?\d{1,2}$/).optional(),
    // "oeste,sur,este,norte" (grados): las unidades del nivel cuyo contorno lo toca.
    bbox: z.string().optional(),
    // Una profundidad: solo las unidades que no cuelgan de ninguna de ella bajo el ámbito (fase 3, C11b).
    fuera: z.string().regex(/^-?\d{1,2}$/).optional(),
    lang: z.enum(["en"]).optional(),
    // La versión de los territorios con la que el cliente rompe la caché HTTP (`conVersionGeo`):
    // no cambia la respuesta (fase 3, C2b: el cliente ya pide por aquí).
    gv: z.string().max(64).optional(),
  })
  .strict();

const malo = (message: string) => NextResponse.json({ error: "bad_request", message }, { status: 400 });

const pendiente = (message: string) => NextResponse.json({ error: "esquema_pendiente", message }, { status: 503 });

/**
 * `GET /api/geom?ambito=<clave>&cartografia=<id>&nivel=<profundidad>[&padre=<clave>][&bbox=o,s,e,n][&fuera=<profundidad>][&asOf=…][&lang=en]`
 *
 * Una `FeatureCollection` con `cartografia`, `nivel` y `tolerancia`; cada feature con `id` = la
 * entidad y las propiedades de una ubicación de `/api/ubicaciones` (`clave`, `nombre`, `codigo`,
 * `esquema`, `padre`, `nHijos`, `profundidad`). Más de 20.000 unidades sin bbox, o más vértices
 * que el presupuesto, es un 400 con la cuenta; un bbox invertido o fuera del mundo, otro. Sin las
 * migraciones 167-170, 503; con la BD que no contesta a tiempo (`statement_timeout`) o sin
 * conexión, 503 con `Retry-After` y sin caché (`lib/errorBd.ts`), nunca un 500 ni media colección.
 * Una colección vacía no se guarda en caché.
 *
 * Licencia y crédito (fase 6, H2): una cartografía que la puerta de licencia no deja servir
 * (`decidirCapa`: una no comercial con `DATAMAPS_PERMITIR_NO_COMERCIAL` apagada) es un 451, antes de
 * leer nada (hasta la fase 6, un 400); la colección lleva `credito`, de quién son sus lindes en esa
 * profundidad (`lib/territorios/creditoCapa.ts`; las de una interpretación traen ya el suyo), y su
 * caché la decide la misma puerta.
 */
const CACHE_GEOM = "public, max-age=3600, s-maxage=86400";

/** La cartografía y la profundidad que la colección dice de sí misma (su cabecera, antes de las features). */
function cabeceraDe(fc: string): { cabecera: string; cartografia: string | null; nivel: number | null; conCredito: boolean } {
  const i = fc.indexOf(',"features":');
  const cabecera = i < 0 ? "" : fc.slice(0, i);
  const c = /"cartografia":\{"id":"([^"\\]+)"/.exec(cabecera);
  const n = /"nivel":"(-?\d{1,2})"/.exec(cabecera);
  return { cabecera, cartografia: c?.[1] ?? null, nivel: n ? Number(n[1]) : null, conCredito: cabecera.includes('"credito":') };
}
async function geomGeneral(req: NextRequest, params: Record<string, string>): Promise<Response> {
  const parsed = QueryGeneral.safeParse(params);
  if (!parsed.success) {
    return NextResponse.json({ error: "bad_request", issues: parsed.error.issues }, { status: 400 });
  }
  const { ambito, padre, cartografia, asOf, nivel, lang } = parsed.data;
  const claveAmbito = ambito === undefined ? null : leerClave(ambito);
  if (ambito !== undefined && !claveAmbito) return malo("ambito no es una clave (id:N, esquema:codigo o nivel:codigo)");
  const clavePadre = padre === undefined ? null : leerClave(padre);
  if (padre !== undefined && !clavePadre) return malo("padre no es una clave (id:N, esquema:codigo o nivel:codigo)");
  const leido = leerBboxEstricto(parsed.data.bbox);
  if (!leido.ok) return malo(leido.mensaje);
  let fecha: string | null = null;
  if (asOf !== undefined) {
    const f = fechaDeAsOf(asOf);
    if (!f) return malo("asOf no es un año ni una fecha que exista");
    fecha = fechaPostgres(f);
  }
  // La cartografía que aporta un dominio (las circunscripciones de una elección): la sirve su lector,
  // con la misma forma (`lib/dominios/servidor.ts`). La de un dominio apagado o sin lector no existe.
  const lector = lectorDeCartografia(cartografia);
  if (lector === undefined) return malo(`cartografía desconocida: ${cartografia}`);
  if (cartografia !== undefined && lector === null) {
    const d = await decidirCartografia(cartografia);
    if (d && !d.servir) return respuestaCapaBloqueada(cartografia, d);
  }
  const peticion = {
    ambito: claveAmbito?.clave ?? null,
    padre: clavePadre?.clave ?? null,
    cartografia: cartografia ?? null,
    fecha,
    nivel: nivel === undefined ? null : Number(nivel),
    bbox: leido.bbox ?? null,
    locale: lang ?? "es",
    fueraDe: parsed.data.fuera === undefined ? null : Number(parsed.data.fuera),
  } as const;
  let r: Awaited<ReturnType<typeof leerGeometriaGeneral>> | null;
  try {
    r = await conObjetoOpcional(
      OBJETOS_GEOMETRIA,
      () => (lector ? lector({ ...peticion, cartografia: cartografia! }) : leerGeometriaGeneral(peticion)),
      null,
    );
  } catch (e) {
    if (esErrorTransitorioBd(e)) return respuestaNoDisponible("bd_no_disponible");
    throw e;
  }
  if (r === null) return pendiente(AVISO_SIN_GEOMETRIA);
  if (!r.ok) {
    return NextResponse.json({ error: r.error, message: r.mensaje, ...r.detalle }, { status: r.estado });
  }
  // El crédito y la puerta de lo servido (la cartografía de la cabecera: sin `cartografia`, la que el
  // servidor eligió para el ámbito). La de un dominio la acredita su gancho (`/api/procedencia`).
  const h = cabeceraDe(r.fc);
  let fc = r.fc;
  let decision = null;
  if (!lector && h.cartografia !== null && h.nivel !== null) {
    const c = await creditoDeCapa(h.cartografia, h.nivel, claveAmbito?.clave ?? null, CACHE_GEOM);
    if (c.decision && !c.decision.servir) return respuestaCapaBloqueada(h.cartografia, c.decision);
    decision = c.decision;
    if (!h.conCredito && c.credito) fc = `${h.cabecera},"credito":${JSON.stringify(c.credito)}${r.fc.slice(h.cabecera.length)}`;
  }
  // Sin la licencia en el catálogo (BD antes de la 187), lo que dijo la lectura, por la misma puerta: lo
  // leído ya pasó el filtro de licencias del catálogo de fronteras, así que aquí solo se elige la caché.
  decision ??= decidirCapa({ comercial: !r.noComercial }, { cache: CACHE_GEOM, permiteNoComercial: true });
  // Como la geometría vieja: caché agresiva, salvo una capa no comercial o una colección vacía.
  return respuestaJson(req, fc, { "Cache-Control": r.vacia ? "no-store" : (decision.cache ?? CACHE_GEOM) });
}

/**
 * Con la BD que no contesta a tiempo, sin conexión o con un resultado roto, 503 con `Retry-After`
 * (`lib/errorBd.ts`), nunca un 500.
 */
export const GET = conBdNoDisponible("bd_no_disponible", leerGeom);

async function leerGeom(req: NextRequest): Promise<Response> {
  const params = Object.fromEntries(req.nextUrl.searchParams.entries());
  // Solo la forma general: la vieja (un nivel por su nombre, `fuente=`, `simplify=`, el ámbito por
  // parámetro o par) se fue en la fase 3, C14a, sin consumidor; lo que es de ella es un 400 que lo
  // dice (`lib/core/peticionGeom.ts`), nunca otra geometría.
  const camino = esPeticionGeneral(params);
  if (camino !== true) return malo(camino.error);
  return geomGeneral(req, params);
}
