import type { NextRequest } from "next/server";
import { leerPeticion } from "@/lib/core/datos";
import { reglasEnBd } from "@/lib/core/metaDato";
import { ErrorDatos, servirDatosCon } from "@/lib/datos/servir";
import { proveedoresDeDatos } from "@/lib/dominios/servidor";
import { LicenciaDenegada, respuestaLicencia } from "@/lib/datos/licencia";
import { DemasiadasCeldas, SinTurno } from "@/lib/datos/tope";
import { esErrorTransitorioBd, respuestaNoDisponible } from "@/lib/errorBd";
import { respuestaJson } from "@/lib/respuestaJson";

export const dynamic = "force-dynamic";

/**
 * LA RUTA GENERAL DEL DATO (generalización, fase 4, D2): cualquier medida, en cualquier ámbito, nivel
 * y periodo, con una sola resolución de fuente, una sola regla de licencia y una sola forma de
 * respuesta. El contrato (la petición, la URL canónica, la respuesta) es `lib/core/datos.ts`; lo que
 * se sirve lo decide `servirDatos` (`lib/datos/servir.ts`).
 *
 *   GET /api/datos?m=<json>&m=…&ambito=<token>&cartografia=<id>[&nivel=<nivel del dato>][&u=<tokens>]
 *                 [&t=<año|día>][&n=<periodos>|&desde=&hasta=][&completar=1][&regla=vigente][&procedencia=1]
 *
 * El ámbito y `u=` aceptan los mismos tokens que `/api/ubicaciones`; uno que nombra otro nivel que
 * el suyo (`u=subregion:150`, la región Europa) se sirve en el de su posición y con la clave de lo que
 * es (`region:150`). `Content-Location` lleva la URL canónica de lo servido (`urlDatos`, con cada
 * token por lo que es).
 *
 * Errores: una petición que no cumple el contrato es un 400 con todos sus errores (`leerPeticion`), y
 * también un desglose por un eje que el proveedor de la medida no declara (`erroresDesglose`);
 * una cartografía o un nivel que no existen, 400; un ámbito, una ubicación o
 * un indicador que no existen, 404 (como `/api/ubicaciones`); más celdas de las que caben, 400
 * `demasiadas_celdas` con `{maximo, estimadas}`; todo lo pedido bloqueado por licencia, 451 (solo
 * desde `lib/datos/licencia.ts`); la BD que no contesta a tiempo o sin conexión, o demasiadas
 * peticiones grandes a la vez, 503 con `Retry-After`: nunca un 200 a medias ni un 500.
 *
 * Caché como `/api/indicadores` (valores): ETag débil y gzip (`respuestaJson`), un día en la caché
 * compartida; sin reglas de agregación en la BD (una anterior a la 161), sin caché.
 */
export async function GET(req: NextRequest): Promise<Response> {
  const lectura = leerPeticion(req.nextUrl.searchParams);
  if (!lectura.ok) return Response.json({ error: "bad_request", errores: lectura.errores }, { status: 400 });
  try {
    return await servirDatosCon(
      lectura.peticion,
      (r, { url }) =>
        respuestaJson(req, JSON.stringify(r), {
          "Cache-Control": reglasEnBd() ? "public, max-age=300, s-maxage=86400" : "no-store",
          "Content-Location": url,
        }),
      // Los proveedores de los dominios (fase 5, P1): el núcleo no los importa, se los da la ruta.
      { proveedores: proveedoresDeDatos() },
    );
  } catch (e) {
    if (e instanceof ErrorDatos) {
      if (e.estado === 503) return respuestaNoDisponible(e.cuerpo.error, e.reintentar);
      return Response.json(e.cuerpo, { status: e.estado });
    }
    if (e instanceof DemasiadasCeldas) {
      return Response.json({ error: "demasiadas_celdas", maximo: e.maximo, estimadas: e.estimadas }, { status: 400 });
    }
    if (e instanceof LicenciaDenegada) return respuestaLicencia(e);
    if (e instanceof SinTurno) return respuestaNoDisponible("demasiadas_peticiones_grandes");
    if (esErrorTransitorioBd(e)) {
      console.error("[api/datos] la BD no pudo contestar a tiempo", e);
      return respuestaNoDisponible("bd_no_disponible");
    }
    throw e;
  }
}
