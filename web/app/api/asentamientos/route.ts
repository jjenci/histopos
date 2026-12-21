import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAsentamientos } from "@/lib/queries";
import { parseBbox } from "@/lib/core/bbox";
import { RE_AS_OF, fechaDeAsOf } from "@/lib/core/asOf";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

/** Tope por defecto de puntos por petición: GeoJSON sin teselas, así que se acota. */
const LIMITE_PUNTOS = 4000;

const Query = z.object({
  // Encuadre "oeste,sur,este,norte" en grados. Obligatorio: los asentamientos se
  // cuentan por cientos de miles y nadie quiere el planeta de una vez.
  bbox: z.string().min(1),
  // Zoom del mapa: se sirven los asentamientos que aparecen a ese zoom o antes.
  zoom: z.coerce.number().int().min(0).max(22),
  // Año del mapa (`YYYY` o `YYYY-MM-DD`, con signo para antes de Cristo); ausente = hoy.
  asOf: z.string().regex(RE_AS_OF).optional(),
  limite: z.coerce.number().int().min(1).max(10000).optional(),
  // Con `en`, el nombre vigente se elige con el inglés por delante.
  lang: z.enum(["en"]).optional(),
  // La cartografía que pinta el mapa (`geo.cartografia.id`): de ella salen los contenedores de cada
  // punto. Ausente o desconocida = la de defecto.
  cartografia: z.string().regex(/^[a-z0-9_]{1,64}$/).optional(),
});

async function leer(req: NextRequest) {
  const parsed = Query.safeParse(Object.fromEntries(req.nextUrl.searchParams.entries()));
  if (!parsed.success) {
    return NextResponse.json({ error: "bad_request", issues: parsed.error.issues }, { status: 400 });
  }
  const bbox = parseBbox(parsed.data.bbox);
  if (!bbox) {
    return NextResponse.json(
      { error: "bad_request", message: "bbox debe ser oeste,sur,este,norte" },
      { status: 400 },
    );
  }
  const fc = await getAsentamientos({
    bbox,
    zoom: parsed.data.zoom,
    fecha: fechaDeAsOf(parsed.data.asOf),
    limite: parsed.data.limite ?? LIMITE_PUNTOS,
    ...(parsed.data.lang ? { lang: parsed.data.lang } : {}),
    cartografia: parsed.data.cartografia ?? null,
  });
  return NextResponse.json(fc, {
    // Encuadre, zoom y año van en la query string: cada combinación es su URL.
    headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" },
  });
}

/** La BD que no contesta a tiempo o sin conexión: 503 con `Retry-After` (`lib/errorBd.ts`). */
export const GET = conBdNoDisponible("bd_no_disponible", leer);
