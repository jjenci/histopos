import { NextRequest } from "next/server";
import { serieDeFaceta } from "@/lib/core/acceso";
import { SerieBloqueada, respuestaSerieBloqueada } from "@/lib/datos/licencia";
import { abrirSerie, type SerieAbierta } from "@/lib/datos/serie";
import { ErrorDatos } from "@/lib/datos/servir";
import { SinTurno } from "@/lib/datos/tope";
import { esErrorTransitorioBd, respuestaNoDisponible } from "@/lib/errorBd";
import { facetaPublica, paginaDato, paginaFaceta } from "@/lib/agentes/facetas";
import { leerFiltros } from "@/lib/agentes/filtros";
import { resolverUrn } from "@/lib/agentes/registro";
import { responderAgentes } from "@/lib/agentes/respuesta";
import { fechaDeAsOf } from "@/lib/core/asOf";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ urn: string; faceta: string }> };

/**
 * Una página de una faceta. Además de los ejes globales admite:
 *   `serie=<id>`   en `datos` (rol sujeto): los valores de esa serie.
 *   `vista=dato`   en `datos` (rol sujeto): la cifra del mapa de cada indicador (`paginaDato`).
 *   `id=<id>`      en `geometrias`: el GeoJSON de esa frontera (`completa=1` sin simplificar).
 *   `asOf=<año>`   la faceta en esa fecha (`1980`, `1980-05-04`, `-0044`; vacío o ilegible = sin día),
 *                  si su proveedor la sabe contestar: el histórico, la ficha, la cronología y las
 *                  relaciones de la entidad en la fecha del mapa (lo que lee el Inspector).
 *   `lang=en`      los nombres que elige un proveedor, en inglés por delante.
 */
export async function GET(req: NextRequest, { params }: Ctx) {
  const { urn, faceta } = await params;
  const sp = req.nextUrl.searchParams;

  // La licencia de una serie la decide `abrirSerie` (`lib/datos/serie.ts` con `licencia.ts`), y se
  // decide lo PRIMERO, con la faceta ya decodificada: antes de resolver el urn, la faceta o el
  // cursor, como cuando cortaba el proxy. Un 451 no depende de lo demás que traiga la URL.
  let serieAbierta: SerieAbierta | null = null;
  const serieId = serieDeFaceta(faceta, sp);
  if (serieId !== null) {
    try {
      serieAbierta = await abrirSerie(serieId);
    } catch (e) {
      if (e instanceof SerieBloqueada) return respuestaSerieBloqueada(e);
      throw e;
    }
  }

  // La vista «Dato» contesta lo transitorio de la BD como las rutas de datos (`lib/errorBd.ts`): 503
  // con `Retry-After` y sin filas (nunca un 200 con filas de menos); lo demás, como las demás facetas.
  if (sp.get("vista") === "dato") {
    let transitorio = false;
    const res = await responderAgentes(async () => {
      try {
        return await paginaDato(await resolverUrn(urn), faceta, leerFiltros(sp));
      } catch (e) {
        transitorio = esErrorTransitorioBd(e) || e instanceof SinTurno || (e instanceof ErrorDatos && e.estado === 503);
        throw e;
      }
    });
    return transitorio ? respuestaNoDisponible("bd_no_disponible") : res;
  }

  const opciones = {
    cursor: sp.get("cursor"),
    limite: sp.get("limite") ? Number(sp.get("limite")) : undefined,
    serie: sp.get("serie"),
    serieAbierta,
    id: sp.get("id"),
    completa: sp.get("completa") === "1",
    fecha: sp.has("asOf") ? fechaDeAsOf(sp.get("asOf")) : undefined,
    lang: sp.get("lang") === "en" ? ("en" as const) : undefined,
  };
  // Pública solo si el proveedor de la faceta lo declara con estas opciones (la ficha de una
  // entidad en una fecha); lo demás, `no-store`.
  let publica = false;
  return responderAgentes(async () => {
    const agente = await resolverUrn(urn);
    const pagina = await paginaFaceta(agente, faceta, leerFiltros(sp), opciones);
    publica = serieAbierta === null && (await facetaPublica(agente, faceta, opciones));
    return pagina;
  }, () => publica);
}
