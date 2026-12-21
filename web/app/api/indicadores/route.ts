import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { esObjetoDeTextos } from "@/lib/core/parametroJson";
import { getIndicadoresDisponibles, getNivelesTerritoriales, getVocabularioDimensiones } from "@/lib/queries";
import { esAlias, reglasEnBd, resolverAlias, type MetaDato } from "@/lib/core/metaDato";
import { asegurarMetaDato } from "@/lib/catalogo/metaDatoServidor";
import { servirIndicadores } from "@/lib/datos/adaptadorIndicadores";
import { LicenciaDenegada, respuestaLicencia } from "@/lib/datos/licencia";
import { ErrorDatos } from "@/lib/datos/servir";
import { DemasiadasCeldas, SinTurno } from "@/lib/datos/tope";
import { monetiza } from "@/lib/datos/licencia";
import { respuestaJson } from "@/lib/respuestaJson";
import { esErrorTransitorioBd, respuestaNoDisponible } from "@/lib/errorBd";
import { EscaleraNoDisponibleError } from "@/lib/territorios/escaleraDato";

export const dynamic = "force-dynamic";

/**
 * Lo más que `?meta=js` espera a la BD cuando el servidor aún no ha leído los metadatos: el
 * script de arranque retiene la hidratación de la app (`app/raiz.tsx`), así que no puede
 * colgarse de una BD lenta. Pasado el tope, la app arranca sin el bloque y lo vuelve a pedir.
 */
const ESPERA_ARRANQUE_MS = 2000;

/**
 * Caché del script de arranque: corta, porque la URL va fija en el HTML de las páginas
 * estáticas y no lleva versión. Con la ETag, revalidar cuesta un 304.
 */
const CACHE_META_JS = "public, max-age=60, s-maxage=60";

const TIPO_JS = "text/javascript; charset=utf-8";

// GET sin `indicador`  → catálogo de indicadores disponibles + variantes.
// GET con `indicador`  → valores por ubicación de ese indicador en un nivel.
const Query = z.object({
  indicador: z.string().min(1).optional(),
  nivel: z.string().min(1).optional(),
  periodo: z.string().min(1).optional(),
  /** Variante como JSON de metadata, p. ej. {"Sexo":"Total"}. */
  variante: z.string().optional(),
  /**
   * Edición concreta (source_id), p. ej. "imf_weo_2026_04". Sigue aceptándose tal
   * cual: viaja en escenarios ya guardados. Manda sobre `dataset`.
   */
  fuente: z.string().min(1).optional(),
  /**
   * Dataset (`indicadores.dataset.codigo`), p. ej. "imf_weo": se sirve su edición
   * VIGENTE. Es lo que elige el gestor de datos activos cuando no se fija una
   * edición histórica.
   */
  dataset: z.string().min(1).optional(),
  /**
   * "1" = autocompletar de abajo a arriba: las ubicaciones que no publiquen dato a
   * este nivel lo reciben agregado desde sus ubicaciones inferiores, marcado con su
   * `procedencia`. Ausente = comportamiento histórico, byte a byte.
   */
  completar: z.enum(["0", "1"]).optional(),
  /**
   * "1" = adjuntar `fuentes`: quién sirve esta consulta y bajo qué licencia. OPT-IN
   * porque cuesta dos consultas más y solo lo necesita quien compone la atribución,
   * no cada repintado del mapa.
   */
  procedencia: z.enum(["0", "1"]).optional(),
  /**
   * "1" junto con `indicador` = devolver la FICHA de catálogo de ese indicador
   * (variantes, niveles y periodos), no sus valores por ubicación. Sin él, un
   * cliente que solo quiere saber cómo se llama y qué periodos tiene un dato
   * tendría que pedir el catálogo entero.
   */
  catalogo: z.enum(["0", "1"]).optional(),
  /**
   * EXPRESIÓN pedida, como JSON: `{"normalizacion":"per_capita","moneda":"int$"}`
   * (`fuente_serie.dimensiones`, migración 084). Se filtra con `@>`, así que un
   * subconjunto vale y omitirlo sirve la expresión por defecto — que es lo que
   * pasaba siempre. Ortogonal a `variante`, que recorta metadata cruda de la
   * fuente; esta recorta vocabulario controlado nuestro.
   */
  dim: z.string().optional(),
  // `fronteras` y `pais` ya no existen (fase 3, C2b): el dato de una división se sirve con su
  // código guardado y, con `entidad=1`, su entidad, que es como la nombra el mapa; no depende de
  // la cartografía pintada. Un enlace viejo que los traiga se lee sin ellos.
  /**
   * Los metadatos del dato (`lib/core/metaDato.ts`): regla de agregación, magnitud, alias,
   * expresión por defecto y destacadas. `1` = el bloque en JSON; `js` = el script de
   * arranque que lo deja en `globalThis.__DATAMAPS_META__` antes del bundle. Manda sobre
   * todo lo demás de la petición.
   */
  meta: z.enum(["1", "js"]).optional(),
  /** "1" = cada fila lleva su `entidad_id` (fase 3, S6). Sin él, la respuesta de siempre. */
  entidad: z.enum(["0", "1"]).optional(),
});

/** El bloque `meta` sin las cartografías con fecha (las lleva el arranque, no el catálogo). */
function sinCartografias(m: MetaDato): MetaDato {
  const { cartografias: _fuera, ...resto } = m;
  void _fuera;
  return resto;
}

/**
 * `?meta=1` y `?meta=js`. Sin metadatos (la BD no contesta y nunca se han leído), el JSON es
 * un 503 y el script uno vacío con 200, sin caché: la app arranca igual, sin agregar nada hasta
 * que el bloque llegue por `?meta=1` (`app/providers.tsx`) o con el catálogo.
 */
async function servirMeta(req: NextRequest, formato: "1" | "js"): Promise<Response> {
  const bloque = await asegurarMetaDato(ESPERA_ARRANQUE_MS);
  if (formato === "js") {
    if (!bloque) {
      return new Response("/* metadatos del dato no disponibles: la app los vuelve a pedir */\n", {
        headers: { "Content-Type": TIPO_JS, "Cache-Control": "no-store" },
      });
    }
    return respuestaJson(
      req,
      `globalThis.__DATAMAPS_META__=${JSON.stringify(bloque)};\n`,
      { "Cache-Control": CACHE_META_JS },
      TIPO_JS,
    );
  }
  if (!bloque) {
    return respuestaNoDisponible("meta_no_disponible");
  }
  return respuestaJson(req, JSON.stringify(bloque), { "Cache-Control": "public, max-age=300, s-maxage=600" });
}

/**
 * Un error transitorio de la BD (tiempo agotado, sin conexión) es un 503 con `Retry-After`, no un
 * 500 (`lib/errorBd.ts`): con la máquina cargada, el autocompletado o un nivel grande pueden pasar
 * del `statement_timeout`, y el cliente reintenta. Una BD que declara niveles del dato sin ninguna
 * escalera (`EscaleraNoDisponibleError`) no puede autocompletar: 503 sin `Retry-After`, que no se
 * arregla reintentando, en vez de un 200 sin reconstruir nada. Lo demás sigue siendo un 500.
 */
export async function GET(req: NextRequest) {
  try {
    return await responder(req);
  } catch (e) {
    if (e instanceof EscaleraNoDisponibleError) {
      console.error("[api/indicadores] sin escalera para autocompletar", e);
      return respuestaNoDisponible("escalera_no_disponible", false);
    }
    if (!esErrorTransitorioBd(e)) throw e;
    console.error("[api/indicadores] la BD no pudo contestar a tiempo", e);
    return respuestaNoDisponible("bd_no_disponible");
  }
}

async function responder(req: NextRequest): Promise<Response> {
  const params = Object.fromEntries(req.nextUrl.searchParams.entries());
  const parsed = Query.safeParse(params);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "bad_request", issues: parsed.error.issues },
      { status: 400 },
    );
  }
  const {
    nivel, periodo, variante, fuente, dataset, completar, procedencia, catalogo, dim, meta,
  } = parsed.data;
  if (meta) return servirMeta(req, meta);
  const indicadorPedido = parsed.data.indicador;
  // Con `indicador`, todo lo que sigue lee el registro de metadatos del servidor: el alias
  // (`indicador_alias`) aquí, y la regla de agregación (`esAutocompletable`) en la rama de
  // valores. Se espera a tenerlo como en la rama del catálogo, sin tope: la respuesta se
  // cachea (hasta un día la de valores) y no debe salir sin alias ni reglas si la BD
  // contesta. Con el bloque ya leído no espera nada; si la última lectura falló, tampoco.
  const metaDato = indicadorPedido ? await asegurarMetaDato() : null;
  // Un código retirado (`densidad`, `pib_ppp`…) sigue respondiendo: se traduce a su
  // código vivo aquí y a su expresión más abajo, cuando ya se ha leído `dim`. Los
  // enlaces y los clientes viejos no se pueden enumerar (migraciones 088 y 098).
  const indicador = indicadorPedido ? resolverAlias(indicadorPedido).codigo : undefined;

  // Catálogo. `catalogo=1` con `indicador` pide la ficha de ESE indicador en vez
  // de sus valores por ubicación: es lo que necesita un enlace compartido para
  // rotular su vista sin pedir el catálogo entero.
  if (!indicador || catalogo === "1") {
    // El vocabulario de dimensiones viaja con el catálogo: de él salen los rótulos
    // de las expresiones y el selector por ejes del cliente (`lib/core/facetasExpresion.ts`).
    // El catálogo COMPLETO lleva también los metadatos del dato: el cliente los vuelve a
    // registrar al llegar (`useIndicadores`), por si el script de arranque falló.
    const pMeta = indicador ? null : asegurarMetaDato();
    // Los niveles territoriales (D11a) van en la MISMA respuesta que las fichas: la cinta de tiempo
    // los necesita a la vez que la ficha (`escaleraDeLaVista`).
    const [vocabulario, nivelesTerritoriales] = await Promise.all([getVocabularioDimensiones(), getNivelesTerritoriales()]);
    const fichas = await getIndicadoresDisponibles({
      ...(indicador ? { indicador } : {}),
      // `nivel` ya se aceptaba y se ignoraba en esta rama: pedir el catálogo de un
      // nivel devolvía el de todos, byte a byte.
      ...(nivel ? { nivel } : {}),
    }, vocabulario);
    // El día entero de `s-maxage` que tenía esta rama no era una decisión de
    // frescura: tapaba los 25 s del catálogo, a costa de dejar una portada de 25 s
    // después de cada despliegue. Ahora el catálogo se sirve de vistas
    // materializadas y ya no hay nada que tapar, así que la caché puede volver a
    // durar lo que tiene sentido que dure: publicar una fuente se ve en minutos y
    // no al día siguiente. La rama de valores conserva su `s-maxage`, que sí
    // responde a datos que no cambian entre publicaciones.
    //
    // `monetiza` se expone para que sea VISIBLE qué está decidiendo la API sobre
    // `comercial`: hoy nada; el día que se ponga la variable, aquí se ve.
    //
    // Gzip y ETag (`respuestaJson`): son ~2 MB sin comprimir en CADA carga de la portada.
    // Sin las cartografías con fecha (fase 4, D9): llegan con el script de arranque o con `?meta=1`, y
    // un bloque sin ellas no toca su registro (`registrarMetaDato`). El catálogo no cambia por D9.
    const leido = await pMeta;
    const bloqueMeta = leido ? sinCartografias(leido) : null;
    return respuestaJson(
      req,
      JSON.stringify({
        indicadores: fichas, vocabulario, monetiza: monetiza(), nivelesTerritoriales,
        ...(bloqueMeta ? { meta: bloqueMeta } : {}),
      }),
      { "Cache-Control": "public, max-age=300, s-maxage=600" },
    );
  }

  // Valores por ubicación. Sin los metadatos del dato (la BD no ha contestado NUNCA desde que
  // arrancó el servidor) no se sabe si el código es un alias ni cómo se agrega: la respuesta
  // saldría sin traducir y, con `completar=1`, sin nada reconstruido, como un 200 normal. Se
  // contesta 503 con `Retry-After`, como `?meta=1`, y el cliente reintenta.
  if (!metaDato) return respuestaNoDisponible("meta_no_disponible");
  if (!nivel) {
    return NextResponse.json(
      { error: "bad_request", issues: [{ message: "nivel requerido con indicador" }] },
      { status: 400 },
    );
  }
  let varianteObj: Record<string, string> | undefined;
  if (variante) {
    try {
      const parsedVar: unknown = JSON.parse(variante);
      // Un array o un valor que no es texto no casa con ninguna serie: es una
      // petición mal formada (400), no una consulta sin resultados (200 vacío).
      if (!esObjetoDeTextos(parsedVar)) throw new Error("forma");
      varianteObj = parsedVar;
    } catch {
      return NextResponse.json(
        { error: "bad_request", issues: [{ message: "variante debe ser un objeto JSON con valores de texto" }] },
        { status: 400 },
      );
    }
  }
  let dimObj: Record<string, string> | undefined;
  if (dim) {
    try {
      const parsedDim: unknown = JSON.parse(dim);
      if (!esObjetoDeTextos(parsedDim)) throw new Error("forma");
      dimObj = parsedDim;
    } catch {
      return NextResponse.json(
        { error: "bad_request", issues: [{ message: "dim debe ser un objeto JSON con valores de texto" }] },
        { status: 400 },
      );
    }
  }
  // Un alias rellena la expresión que su código viejo implicaba, sin pisar una
  // explícita (`resolverAlias` nunca lo hace).
  if (indicadorPedido && esAlias(indicadorPedido)) {
    dimObj = resolverAlias(indicadorPedido, dimObj).dimensiones ?? undefined;
  }

  // La ruta general del dato (fase 4, D3): `servirDatos` resuelve fuente, año, licencia y
  // reconstrucción, y el adaptador (`lib/datos/adaptadorIndicadores.ts`) traduce la petición y la
  // respuesta a las de siempre, campo a campo y en el mismo orden.
  let cuerpo;
  try {
    cuerpo = await servirIndicadores({
      indicador,
      ...(dimObj ? { dimensiones: dimObj } : {}),
      ...(varianteObj ? { variante: varianteObj } : {}),
      nivel,
      ...(periodo !== undefined ? { periodo } : {}),
      ...(fuente !== undefined ? { fuente } : {}),
      ...(dataset !== undefined ? { dataset } : {}),
      completar: completar === "1",
      procedencia: procedencia === "1",
      entidad: parsed.data.entidad === "1",
    });
  } catch (e) {
    // 451 Unavailable For Legal Reasons, el de `lib/datos/licencia.ts`: decidido sobre las series que
    // se sirven, con el cuerpo de siempre y sin caché (depende de la configuración, no del dato).
    if (e instanceof LicenciaDenegada) return respuestaLicencia(e, { sinBloqueados: true });
    if (e instanceof ErrorDatos && e.estado === 503) return respuestaNoDisponible(e.cuerpo.error, e.reintentar);
    if (e instanceof SinTurno) return respuestaNoDisponible("demasiadas_peticiones_grandes");
    if (e instanceof DemasiadasCeldas) {
      return NextResponse.json({ error: "demasiadas_celdas", maximo: e.maximo, estimadas: e.estimadas }, { status: 400 });
    }
    throw e;
  }

  return respuestaJson(
    req,
    JSON.stringify(cuerpo),
    // Sin reglas en el registro (una BD anterior a la 161) no se ha autocompletado nada: esa
    // respuesta no se cachea, la siguiente ya saldrá bien.
    { "Cache-Control": reglasEnBd() ? "public, max-age=300, s-maxage=86400" : "no-store" },
  );
}
