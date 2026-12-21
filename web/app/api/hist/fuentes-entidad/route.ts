import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { RE_AS_OF, fechaDeAsOf, fechaPostgres } from "@/lib/core/asOf";
import { getFuentesDeEntidad } from "@/lib/dominios/historico/servidor/fuentesEntidad";
import { cacheDeListadoDeCapas } from "@/lib/datos/licencia";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

const Query = z.object({
  // El `id` de `geo.entidad`: un bigint, y el `entidad_id` de las features del mapa.
  entidad: z.string().regex(/^[1-9]\d{0,14}$/),
  asOf: z.string().regex(RE_AS_OF),
});

/**
 * Qué dice cada fuente de una entidad en una fecha, para la ficha del mapa histórico.
 *
 * Ruta aparte de la ficha de la entidad (las facetas de `/api/agentes/<urn>`) porque la ficha es de OHM y esto no: se pide al
 * abrir la sección, y con una BD sin la 160 responde una lista vacía en vez de tirar la ficha.
 *
 * La fecha es obligatoria por lo mismo que en `/api/geom`: «qué dice» cambia con el año, y
 * elegir uno por quien pregunta sería responder a otra pregunta.
 */
async function leer(req: NextRequest) {
  const parsed = Query.safeParse(Object.fromEntries(req.nextUrl.searchParams.entries()));
  if (!parsed.success) {
    return NextResponse.json({ error: "bad_request", issues: parsed.error.issues }, { status: 400 });
  }
  const leida = fechaDeAsOf(parsed.data.asOf);
  if (!leida) {
    return NextResponse.json({ error: "bad_request", message: "asOf no es una fecha" }, { status: 400 });
  }
  const fuentes = await getFuentesDeEntidad(Number(parsed.data.entidad), fechaPostgres(leida));
  return NextResponse.json(
    { fuentes },
    { headers: { "Cache-Control": cacheDeListadoDeCapas("public, max-age=3600, s-maxage=86400") } },
  );
}

/** La BD que no contesta a tiempo o sin conexión: 503 con `Retry-After` (`lib/errorBd.ts`). */
export const GET = conBdNoDisponible("bd_no_disponible", leer);
