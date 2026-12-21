import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getFuentesFronteras, resolverFuenteFronteras } from "@/lib/queries";
import { asegurarCartografias } from "@/lib/catalogo/metaDatoServidor";
import { fuentesOfrecidas } from "@/lib/catalogo/temaCartografias";
import { cacheDeListadoDeCapas } from "@/lib/datos/licencia";
import { conBdNoDisponible } from "@/lib/errorBd";

export const dynamic = "force-dynamic";

/**
 * Entre qué fronteras puede elegir el usuario en este nivel.
 *
 * Ruta aparte de `/api/geom` porque responde a otra pregunta y tiene otro ciclo de
 * vida: la geometría son megabytes y se pide al pintar; esto son diez líneas y se pide
 * al abrir el selector. Además así el catálogo se puede cachear fuerte sin arrastrar
 * la geometría, y el selector no depende de que el mapa haya cargado.
 *
 * Desde la fase 6 (H1) es un adaptador sobre el catálogo de cartografías: quita las que el catálogo
 * no ofrece (dominio apagado, licencia no servible; `fuentesOfrecidas`). Con lo de hoy, mismo cuerpo.
 *
 * Devuelve SIEMPRE `porDefecto` resuelto contra lo que hay cargado de verdad, para que
 * el cliente pueda marcar la opción activa sin replicar la regla de defecto.
 */
const Query = z.object({ nivel: z.string().min(1) });

async function leer(req: NextRequest) {
  const parsed = Query.safeParse(
    Object.fromEntries(req.nextUrl.searchParams.entries()),
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: "bad_request", issues: parsed.error.issues },
      { status: 400 },
    );
  }
  const { nivel } = parsed.data;
  const [todas, defectoDeSiempre] = await Promise.all([
    getFuentesFronteras(nivel),
    resolverFuenteFronteras(nivel, null),
    asegurarCartografias(),
  ]);
  // Adaptador sobre el catálogo de cartografías (fase 6, H1): sin las que no ofrece.
  const { fuentes, porDefecto } = fuentesOfrecidas(todas, defectoDeSiempre);
  return NextResponse.json(
    { fuentes, porDefecto },
    // Con las capas no comerciales encendidas las nombra, y apagarlas tiene que notarse.
    { headers: { "Cache-Control": cacheDeListadoDeCapas("public, max-age=300, s-maxage=3600") } },
  );
}

/** La BD que no contesta a tiempo o sin conexión: 503 con `Retry-After` (`lib/errorBd.ts`). */
export const GET = conBdNoDisponible("bd_no_disponible", leer);
