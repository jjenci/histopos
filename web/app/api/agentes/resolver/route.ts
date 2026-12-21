import { NextRequest } from "next/server";
import { z } from "zod";
import { sql } from "@/lib/db";
import { responderAgentes } from "@/lib/agentes/respuesta";
import { AgenteNoEncontradoError } from "@/lib/agentes/registro";
import { clasificarCodigoHist } from "@/lib/dominios/historico/codigoHist";
import { entidadDeCodigoHist } from "@/lib/dominios/historico/servidor/polity";
import { fechaDeAsOf } from "@/lib/core/asOf";
import { ESQUEMA_PAIS } from "@/lib/agentes/etiquetas";
import { error } from "@/lib/ingesta/respuesta";
import { esNivelAdm, idDeDivision } from "@/lib/core/divisionVieja";
import { leerClave } from "@/lib/core/clave";

export const dynamic = "force-dynamic";

const Query = z.object({
  /** El nivel textual con el que el mapa nombra una ubicación: lo traduce la BD
   *  (`indicadores.nivel_esquema`), no aquí. Sin él, el código es uno del mapa HISTÓRICO
   *  (ISO-3, `entidad:id:N`, `Q…`, `ohm:…`): se resuelve como en sus facetas. */
  nivel: z.string().trim().min(1).max(40).optional(),
  codigo: z.string().trim().min(1).max(80),
  /** La fecha del mapa (`1980`, `1980-05-04`, `-0044`), para un código que no es
   *  único en el tiempo. Opcional: sin ella, la entidad vigente o la más reciente. */
  fecha: z.string().trim().max(20).optional(),
});

/**
 * Del par (nivel, código) del mapa al urn del agente. El mismo resolutor que usa la ingesta para
 * colgar cada observación de su entidad (`indicadores.resolver_entidad`, que la busca en
 * `geo.entidad_codigo` con el esquema del nivel), así que el mapa y el explorador no pueden
 * discrepar sobre quién es «ES».
 *
 * En el nivel de los PAÍSES (el de `indicadores.nivel_esquema` cuyo esquema es el ISO-3: un dato,
 * no un nombre escrito aquí) el código puede venir del mapa HISTÓRICO, que nombra las entidades sin
 * ISO-3 por su urn (`entidad:id:N`) y que hasta hace poco usaba `Q…` u `ohm:…`. Esos se resuelven
 * antes, con la misma regla que la ficha histórica (`entidadDeCodigoHist`, por `hist.entity_code` y
 * `geo.entidad_codigo`, nunca por la nota de OHM); un ISO-3 que el resolutor no conoce, después.
 * En cualquier otro nivel, o con un nivel que no está en el catálogo, solo el resolutor: 404 si no
 * resuelve. Sin nivel, solo el código del mapa histórico (`entidadDeCodigoHist`): así lo piden el
 * Inspector y un `sel=` viejo (`lib/vista/selHistLegado.ts`), sin saber cómo se llama el nivel.
 */
export async function GET(req: NextRequest) {
  const parsed = Query.safeParse(Object.fromEntries(req.nextUrl.searchParams.entries()));
  if (!parsed.success) return error("bad_request", "Faltan nivel y código", 400, { issues: parsed.error.issues });
  const { nivel, codigo: codigoMapa } = parsed.data;
  if (nivel === undefined) {
    if (!clasificarCodigoHist(codigoMapa)) return error("bad_request", "Sin nivel, solo un código del mapa histórico", 400);
    const fecha = parsed.data.fecha ? fechaDeAsOf(parsed.data.fecha) : null;
    return responderAgentes(async () => {
      const id = await entidadDeCodigoHist(codigoMapa, fecha);
      if (!id) throw new AgenteNoEncontradoError(`Ninguna entidad para ${codigoMapa}`);
      return { urn: `entidad:id:${id}` };
      // Pública: qué entidad nombra un código del mapa histórico no depende de quién lo pide.
    }, () => true);
  }
  // Una ubicación que el mapa ya nombra por su entidad (`id:N`, las de los niveles servidos, fase 3
  // C2b) no se traduce: es esa entidad, sea cual sea el nivel, si existe (404 si no).
  const clave = leerClave(codigoMapa);
  if (clave && "id" in clave) {
    return responderAgentes(async () => {
      const [e] = await sql<{ id: number }[]>`SELECT e.id FROM geo.entidad e WHERE e.id = ${clave.id}::bigint`;
      if (!e) throw new AgenteNoEncontradoError(`Ninguna entidad id:${clave.id}`);
      return { urn: `entidad:id:${Number(e.id)}` };
    });
  }
  // El mapa nombra a las divisiones del mundo `ADM:<id>`, y `geo.entidad_codigo` las
  // conoce por el id a secas (esquema `world_admin_area`): el prefijo es del mapa, no
  // del código. El enlace del mapa ya lo quita; aquí se tolera por si llega entero.
  const codigo = esNivelAdm(nivel) ? (idDeDivision(codigoMapa) ?? codigoMapa) : codigoMapa;
  // Una fecha que no se entiende se ignora, como en el mapa: se resuelve sin ella.
  const fecha = parsed.data.fecha ? fechaDeAsOf(parsed.data.fecha) : null;
  return responderAgentes(async () => {
    const id = await resolver(nivel, codigo, fecha);
    if (!id) throw new AgenteNoEncontradoError(`Ninguna entidad para ${nivel} ${codigo}`);
    return { urn: `entidad:id:${id}` };
  });
}

async function resolver(nivel: string, codigo: string, fecha: string | null): Promise<number | null> {
  // El esquema del nivel y el resolutor, de una vez. La fecha por texto, como en el resto: el
  // driver no sabe serializar un año a. C. Con fecha se intenta primero la entidad vigente
  // entonces y, si no hay, cualquiera.
  const [r] = await sql<{ esquema: string | null; id: number | null }[]>`
    SELECT (SELECT ne.esquema FROM indicadores.nivel_esquema ne WHERE ne.nivel = ${nivel}) AS esquema,
           COALESCE(indicadores.resolver_entidad(${nivel}, ${codigo}, ${fecha}::text::date),
                    indicadores.resolver_entidad(${nivel}, ${codigo})) AS id
  `;
  const hist = r?.esquema === ESQUEMA_PAIS ? clasificarCodigoHist(codigo) : null;
  // Un código del mapa histórico que no es un ISO-3 (`entidad:id:N`, un QID, una
  // relación de OHM en cualquier grafía): por la misma resolución que la ficha.
  if (hist && hist.esquema !== ESQUEMA_PAIS) return entidadDeCodigoHist(codigo, fecha);
  if (r?.id) return Number(r.id);
  // Un ISO-3 que solo conoce el mapa histórico (una polity sin entidad moderna).
  return hist ? entidadDeCodigoHist(codigo, fecha) : null;
}
