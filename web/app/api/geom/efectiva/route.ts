import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { leerClave } from "@/lib/core/clave";
import { MAX_PIEZAS, esCodigoVirtual, leerClaves } from "@/lib/core/contornoEfectivo";
import { AVISO_SIN_UBICACIONES, OBJETOS_UBICACIONES, conObjetoOpcional } from "@/lib/esquemaOpcional";
import { esErrorTransitorioBd, respuestaNoDisponible } from "@/lib/errorBd";
import { respuestaJson } from "@/lib/respuestaJson";
import { leerContornoEfectivo } from "@/lib/territorios/contornoEfectivo";

export const dynamic = "force-dynamic";

// Contorno EFECTIVO de una ubicación en el escenario: `geom(ubicación) − ∪sin + ∪con`, unido y
// simplificado EN SERVIDOR (por qué, qué geometría se usa y de dónde salen su cartografía y su
// tolerancia, en `lib/territorios/contornoEfectivo.ts`). Solo lectura, pública como `/api/geom`.
// Por clave y cartografía (fase 3, S10; desde C10, la única forma):
//
//   GET /api/geom/efectiva?ubicacion=<clave|VIR:id>[&cartografia=<id>][&nivel=<profundidad>]
//        [&sin=<clave,…>][&con=<clave,…>][&tolerancia=<la de la capa>|&simplify=<tolerancia>]
//   · `ubicacion`: `id:N`, `esquema:codigo` o `nivel:codigo`; o una virtual (`VIR:<id>`), que no
//     tiene geometría propia: solo admite `con`, y `nivel` (su profundidad declarada) para comprobar
//     que sus piezas están por debajo y tomar la tolerancia de su nivel.
//   · `cartografia`: la de la geometría; por defecto, la de la ubicación (con una virtual, la de su
//     primera pieza; si una pieza no está en la de la ubicación, la de esa pieza). Una con fecha es
//     400: sus lindes son de un año.
//   · `sin`/`con`: claves de unidades de la cartografía por debajo de la ubicación; como mucho
//     `MAX_PIEZAS` entre las dos.
//   · `tolerancia`: la de la capa en la que el cliente dibuja la unidad (la `tolerancia` de su colección
//     de `/api/geom`), para que el contorno case con sus hijas y con la misma unidad sin escenario
//     (fase 3, C11b); si baja del suelo de los niveles del mundo hasta el primero bajo el país (0,01),
//     se sube a él.
//   · `simplify`: la tolerancia exacta del resultado; no baja de ese suelo (400 si baja). Sin ninguna
//     de las dos, la del nivel del dato de la ubicación. Las dos a la vez, 400.
//   · `gv`: la versión de los territorios que el cliente pone en toda URL de geometría
//     (`conVersionGeo`): solo cambia la URL, para la caché HTTP.
//   Una `FeatureCollection` con `cartografia` y `tolerancia`; su feature, `id` = la entidad
//   canónica y `{clave, nombre, profundidad, efectiva, sin, con}`. 404 si una clave no resuelve.
//
// La forma de antes (`nivel=<nombre>&codigo=…&fuente=…`, piezas `nivel:codigo` de una escalera
// escrita en el código) se fue en C10 con el cliente que la pedía: es un 400 (parámetros que no son
// de esta forma).
//
// Sin las migraciones 167-169, 503 `esquema_pendiente`; con la BD que no contesta a tiempo o sin
// conexión, 503 con `Retry-After` (`lib/errorBd.ts`), como `/api/geom`.

const Query = z
  .object({
    ubicacion: z.string().min(1).max(80),
    // Un id de `geo.cartografia`; si no existe, 400 (lo dice la BD).
    cartografia: z.string().regex(/^[a-z0-9_]{1,64}$/).optional(),
    // La profundidad declarada de una virtual.
    nivel: z.string().regex(/^-?\d{1,2}$/).optional(),
    sin: z.string().max(30_000).optional(),
    con: z.string().max(30_000).optional(),
    simplify: z.coerce.number().min(0).max(0.5).optional(),
    tolerancia: z.coerce.number().min(0).max(0.5).optional(),
    gv: z.string().max(32).optional(),
  })
  .strict();

const mal = (message: string) => NextResponse.json({ error: "bad_request", message }, { status: 400 });

/** Mismo caché que `/api/geom`: el contorno depende solo de la URL y la cartografía casi no cambia. */
const CACHE = { "Cache-Control": "public, max-age=3600, s-maxage=86400" };

export async function GET(req: NextRequest) {
  const params = Object.fromEntries(req.nextUrl.searchParams.entries());
  const parsed = Query.safeParse(params);
  if (!parsed.success) {
    return NextResponse.json({ error: "bad_request", issues: parsed.error.issues }, { status: 400 });
  }
  const { ubicacion, cartografia, nivel, simplify, tolerancia } = parsed.data;
  if (simplify !== undefined && tolerancia !== undefined) {
    return mal("simplify (la tolerancia exacta) o tolerancia (la de la capa), no las dos");
  }
  const clave = esCodigoVirtual(ubicacion) ? ubicacion : leerClave(ubicacion)?.clave;
  if (!clave) return mal("ubicacion no es una clave (id:N, esquema:codigo o nivel:codigo) ni una unidad virtual (VIR:id)");
  const sin = leerClaves(parsed.data.sin, "sin");
  if (!sin.ok) return mal(sin.message);
  const con = leerClaves(parsed.data.con, "con");
  if (!con.ok) return mal(con.message);
  if (sin.claves.length + con.claves.length > MAX_PIEZAS) {
    return mal(`demasiadas piezas (sin + con): como mucho ${MAX_PIEZAS}`);
  }
  try {
    const r = await conObjetoOpcional(
      OBJETOS_UBICACIONES,
      () =>
        leerContornoEfectivo({
          ubicacion: clave,
          cartografia: cartografia ?? null,
          profundidad: nivel === undefined ? null : Number(nivel),
          sin: sin.claves,
          con: con.claves,
          tolerancia: simplify ?? null,
          toleranciaCapa: tolerancia ?? null,
        }),
      undefined,
    );
    if (r === undefined) {
      return NextResponse.json({ error: "esquema_pendiente", message: AVISO_SIN_UBICACIONES }, { status: 503 });
    }
    if (!r.ok) return NextResponse.json({ error: r.error, message: r.mensaje }, { status: r.estado });
    return respuestaJson(req, r.fc, CACHE);
  } catch (e) {
    if (esErrorTransitorioBd(e)) return respuestaNoDisponible("bd_no_disponible");
    throw e;
  }
}
