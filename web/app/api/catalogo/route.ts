import type { NextRequest } from "next/server";
import { servirCatalogo } from "@/lib/catalogo/servirCatalogo";
import { servirTemaCartografias, TEMA_CARTOGRAFIAS } from "@/lib/catalogo/temaCartografias";
import { aportesDeCatalogo } from "@/lib/dominios/servidor";
import { esErrorTransitorioBd, respuestaNoDisponible } from "@/lib/errorBd";
import { cacheDeListadoDeCapas } from "@/lib/datos/licencia";
import { respuestaJson } from "@/lib/respuestaJson";

export const dynamic = "force-dynamic";

/**
 * EL CATÁLOGO DE LOS DOMINIOS (fase 5, P3a): lo que cada dominio encendido declara de sí mismo (el
 * electoral: sus elecciones como periodos por jurisdicción, su vocabulario y, si se piden, sus
 * partidos). El contrato está en `lib/catalogo/servirCatalogo.ts`; lo de cada dominio, en su aporte
 * (`CATALOGO_DOMINIOS`, `lib/dominios/servidor.ts`).
 *
 *   GET /api/catalogo[?dominio=<id>,…][&partes=<parte>,…][&<filtro>=<valor>]
 *
 * Y los temas del núcleo, que no son de ningún dominio (`tema=`; fase 6, H1):
 *
 *   GET /api/catalogo?tema=cartografias[&eje=<id>]   (`lib/catalogo/temaCartografias.ts`)
 *
 * Errores: un dominio o una parte que no existen, 400 con `errores`; la BD que no contesta, 503 con
 * `Retry-After`. Caché como la de `/api/elections` (cinco minutos en el navegador, una hora en la
 * compartida), con ETag débil y gzip (`respuestaJson`), como las demás rutas de catálogo.
 */
export async function GET(req: NextRequest): Promise<Response> {
  try {
    const params = req.nextUrl.searchParams;
    const tema = params.get("tema");
    const r =
      tema === null
        ? await servirCatalogo(params, aportesDeCatalogo())
        : tema === TEMA_CARTOGRAFIAS
          ? await servirTemaCartografias(params)
          : { ok: false as const, errores: [`tema: «${tema}» no existe (${TEMA_CARTOGRAFIAS})`] };
    if (!r.ok) return Response.json({ error: "bad_request", errores: r.errores }, { status: 400 });
    // Con las capas no comerciales encendidas, el tema las nombra: apagarlas tiene que notarse.
    const cache = tema !== null ? cacheDeListadoDeCapas("public, max-age=300, s-maxage=3600") : "public, max-age=300, s-maxage=3600";
    return respuestaJson(req, JSON.stringify(r.cuerpo), { "Cache-Control": cache });
  } catch (e) {
    if (esErrorTransitorioBd(e)) {
      console.error("[api/catalogo] la BD no pudo contestar a tiempo", e);
      return respuestaNoDisponible("bd_no_disponible");
    }
    throw e;
  }
}
