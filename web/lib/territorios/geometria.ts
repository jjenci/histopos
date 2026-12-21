// ─────────────────────────────────────────────────────────────────────────────
// La geometría de un nivel bajo un ámbito, en una cartografía y una fecha: lo que sirve
// `GET /api/geom` (generalización, fase 3, S3; desde C14a su único camino: lo que no es de esta forma
// es un 400, `lib/core/peticionGeom.ts`). Es la pareja de `/api/ubicaciones` (`./ubicaciones`): mismo
// ámbito, misma cartografía (`geo.cartografia_de`), mismo nivel (profundidad declarada), mismas
// unidades (`geo.hijas_de`) con la misma clave, código y padre; aquí con su contorno.
//
// DE DÓNDE SALE CADA CONTORNO. De `geo.frontera_resolucion` (migración 170): la geometría de cada
// frontera ya simplificada a cada tolerancia del catálogo `geo.resolucion`, leída con sus
// lectoras (`geo.puntos_resolucion` para el presupuesto, `geo.geometria_resolucion` para la
// geometría), nunca a mano. La FUENTE de un nivel es la de la cartografía cuyo rango
// (`geo.cartografia_fuente`) cubre su profundidad (en CGAZ, CGAZ en 1-2 y gbOpen en 3-5; en el
// IGN, las líneas límite en 1-3 y el seccionado del INE en 4); por encima de todos los rangos (los
// países, las subregiones), todas las de la cartografía y las del esqueleto, la más cercana
// primero. Una entidad con contorno en dos de esas fuentes sale una vez, con el de la primera.
//
// LA TOLERANCIA la decide `lib/core/resolucion.ts` con el área y las unidades del nivel bajo el
// ámbito (`geo.niveles_de`) y lo que pesa la geometría a cada resolución
// (`geo.puntos_resolucion`): una de las del catálogo, exacta, que es la que se le pasa a la
// lectora. Sin bbox la petición es el ámbito (o el padre) entero, y cuenta además su encuadre (el
// lado del área del nivel bajo él, `ladoAmbito`; fase 3, C11b): las secciones de una provincia, a
// 0,0006; con bbox, no. Más de 20.000 unidades sin bbox, o más vértices que el presupuesto aun a la más
// gruesa, es un 400 que dice cuántas: el cliente pide por padre o por bbox. Sin bbox, primero se
// pesa SOLO la del lado del nivel (`leerPeso`, la misma cuenta que `geo.puntos_resolucion` a esa
// resolución): si cabe, es la que sale (la más fina que cabe no es más gruesa que ella) y no hace
// falta pesar las doce (fase 3, C8: las secciones de una provincia, 117 ms menos en caliente y
// 0,6 s en frío). Si no cabe, se pesan todas, como siempre: la tolerancia es la misma.
//
// POR BBOX, las unidades del nivel (bajo el ámbito) cuyo contorno toca el bbox, con la regla de
// la lectora (la frontera cruda toca el bbox). Primero cuáles son y cuánto pesan a la tolerancia
// del lado del nivel, sin traer geometría; si no caben, la tolerancia que quepa
// (`geo.puntos_resolucion` por entidades); y después su contorno, por entidades. No se mira un
// bbox donde caben más de 20.000 unidades típicas del nivel (área / lado²), ni se sirve uno del
// que salen más: la memoria de la web no depende del tamaño del bbox.
//
// LA ENTIDAD CANÓNICA (migración 171). Desde la 171, `geo.hijas_de` y `geo.ubicacion_de` dan la
// entidad canónica de cada territorio (un estado de EE. UU. en CGAZ es la entidad de Natural
// Earth, la del dato), pero la geometría (`geo.frontera_resolucion`) y la jerarquía
// (`geo.ubicacion_nivel`) siguen por la entidad de cada cartografía. Así que la geometría se pide
// por la unidad de la cartografía (`geo.entidad_en_cartografia`) y la feature sale con la
// canónica (`geo.canonica`); si el padre está dentro del ámbito, también por sus unidades
// (`enLaCartografia`, S2b). Sin la 171 (la función no está: `to_regprocedure`, en `leerContexto`),
// la entidad es la propia y no se traduce nada: el mismo código vale antes y después.
//
// EL ÁMBITO MISMO (fase 3, C9a). Con `nivel` = la profundidad del propio ámbito (y sin padre ni bbox),
// la colección es el ámbito como una sola unidad: la raíz pintada entera (la nación es el país España,
// un país más; antes, `/api/geom?nivel=nacion` con una feature `ES`) y el contorno de su capa de padres.
// Su contorno, el de su cartografía (las fuentes de su profundidad, como cualquier nivel) a la
// tolerancia de su primer nivel: así casa con el de sus hijas, que es con quien se dibuja.
//
// LAS SUELTAS (`fuera=<profundidad>`, fase 3, C11b). Un nivel que pasa del tope se reparte por las
// unidades del primer nivel bajo el ámbito (`nivelServido.ts`, `porPadres`); las que no cuelgan de
// ninguna de ellas (177 comunas de Francia cuelgan del país sin región: 104 directamente y 73 de 59
// cantones sin región) se quedaban fuera. Con `fuera`, solo esas: las del nivel bajo el ámbito cuyo
// camino no pasa por ninguna unidad de esa profundidad. Se buscan bajando desde el ámbito por
// `padre_id` sin entrar en las unidades de esa profundidad (`recorridoSueltas`), así que el coste es el
// de lo que queda fuera y no el del nivel entero: leerlas filtrando el nivel entero eran 64 s y un 503
// en la India (649.707 aldeas), con una conexión del pool retenida. El tope se mira contándolas antes
// de leer nada (la cuenta para en el tope + 1); su tolerancia, la del lado (no son un ámbito entero
// que se vea encuadrado).
//
// LA FORMA. Una `FeatureCollection` con `cartografia: {id, conFecha}`, `nivel` (la profundidad
// como texto) y `tolerancia`; cada feature con `id` = la entidad canónica (sin la 171, la
// entidad tal cual, como `/api/ubicaciones`) y las propiedades de una
// ubicación de `/api/ubicaciones`: `{clave, nombre, codigo, esquema, padre, nHijos,
// profundidad}`. Una unidad de una sola pieza va como `Polygon` (`ST_GeometryN`), como las rutas
// viejas; la 170 guarda siempre `MultiPolygon`. Seis decimales, como siempre.
//
// LAS CARTOGRAFÍAS CON FECHA (OpenHistoricalMap y las interpretaciones de la 160) salen de la BD por
// una sola función, `geo.fronteras_en` (fase 6, H4; `./fronterasEn`), que dibuja los países del mundo
// en una fecha para cualquiera de ellas; cada feature con entidad lleva su `id` y su `clave`. Su
// catálogo y su filtro de licencias son los del catálogo de fronteras (`resolverFuenteFronteras`, el
// de `/api/geom/fuentes`) para el nivel del dato de los países; su tolerancia, la del lado de los
// países del mundo en la cartografía de defecto.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { filaUnica, filasEnteras } from "@/lib/errorBd";
import { nombreDeUbicacion } from "@/lib/agentes/etiquetas";
import { cartografiaConFecha } from "@/lib/core/cartografia";
import type { BBox } from "@/lib/core/bbox";
import { claveDeEntidad } from "@/lib/core/clave";
import {
  PRESUPUESTO_VERTICES,
  TOPE_UNIDADES,
  bboxExcesivo,
  faltaAcotar,
  ladoAmbito,
  ladoNivel,
  toleranciaGeom,
  type PuntosResolucion,
} from "@/lib/core/resolucion";
import { asegurarCatalogo } from "@/lib/i18n/catalogoServidor";
import type { Locale } from "@/lib/i18n/rutas";
import { resolverFuenteFronteras } from "@/lib/queries";
import { esInterpretacionNoComercial } from "./creditoCapa";
import { fronterasDeInterpretacion, fronterasDelModelo } from "./fronterasEn";
import { soberaniaDe, type SoberaniaDeUnidad } from "./soberania";
import {
  codigoDe,
  enLaCartografia,
  fechaSql,
  leerContexto,
  leerNiveles,
  padreDentro,
  reservaEsquemas,
  type FilaContexto,
  type FilaNivel,
  type FilaUbicacion,
} from "./ubicaciones";

export interface PeticionGeom {
  /** Tokens ya validados con `leerClave` (`null` = el mundo / sin padre). */
  ambito: string | null;
  padre: string | null;
  /** La cartografía elegida (`null` = la que le toque al ámbito). */
  cartografia: string | null;
  /** Fecha para Postgres (`fechaPostgres`); `null` = hoy. */
  fecha: string | null;
  /** Profundidad declarada de las unidades (`null` = el primer nivel bajo el ámbito o el padre). */
  nivel: number | null;
  bbox: BBox | null;
  locale: Locale;
  /**
   * Solo las unidades del nivel que NO cuelgan de ninguna unidad de esta profundidad bajo el ámbito
   * (sin `padre` ni `bbox`): las que no alcanza un reparto por padres de esa profundidad (las comunas de
   * Francia que cuelgan del país sin región; fase 3, C11b). Ausente o `null`: todas.
   */
  fueraDe?: number | null;
}

export type ResultadoGeom =
  | {
      ok: true;
      /** La `FeatureCollection`, ya serializada. */
      fc: string;
      /** Capa no comercial: se sirve sin caché compartida. */
      noComercial: boolean;
      /**
       * Sin ninguna feature: no se guarda en caché (un nivel que no existe hoy puede existir
       * tras un `niveles-refrescar`).
       */
      vacia: boolean;
    }
  | {
      ok: false;
      estado: 400 | 404;
      error: string;
      mensaje: string;
      detalle?: Record<string, unknown>;
    };

const fallo = (
  estado: 400 | 404,
  error: string,
  mensaje: string,
  detalle?: Record<string, unknown>,
): ResultadoGeom => ({ ok: false, estado, error, mensaje, ...(detalle ? { detalle } : {}) });

/** Una fuente que puede dar contorno a un nivel, en orden de preferencia. */
interface FilaFuente {
  fuente_id: string;
  cubre: boolean;
}

/** El contorno de una entidad tal como sale de la lectora. */
interface FilaGeom {
  entidad_id: number;
  frontera_id: number;
  orden: number;
  n_puntos: number;
  geojson: string;
}

/**
 * Una unidad del bbox: la ubicación (con la entidad canónica) y lo que pesa su contorno, sin el
 * contorno; `propia`, la entidad de la cartografía, por la que se pide la geometría.
 */
type FilaBbox = FilaUbicacion & Omit<FilaGeom, "geojson"> & { propia: number };

/** Un fragmento de SQL. */
type Fragmento = ReturnType<typeof sql>;

/** La geometría leída por la entidad de la cartografía, con la canónica (`propias`: propia → canónica). */
function aCanonicas(filas: readonly FilaGeom[], propias: ReadonlyMap<number, number>): FilaGeom[] {
  return filas.flatMap((f) => {
    const id = propias.get(f.entidad_id);
    return id === undefined ? [] : [{ ...f, entidad_id: id }];
  });
}

/**
 * Las fuentes del nivel `profundidad` de una cartografía, en orden: las suyas cuyo rango la
 * cubre; si ninguna, todas las suyas y las del esqueleto (rango negativo), la propia y la más
 * cercana antes.
 */
export async function fuentesDeNivel(cartografia: string, profundidad: number): Promise<string[]> {
  const filas = await sql<FilaFuente[]>`
    SELECT cf.fuente_id,
           bool_or(cf.cartografia_id = ${cartografia}
                   AND ${profundidad}::int BETWEEN cf.profundidad_desde AND cf.profundidad_hasta) AS cubre
      FROM geo.cartografia_fuente cf
     WHERE cf.cartografia_id = ${cartografia} OR cf.profundidad_hasta < 0
     GROUP BY cf.fuente_id
     ORDER BY 2 DESC,
              min(CASE WHEN cf.cartografia_id = ${cartografia} THEN 0 ELSE 1 END),
              min(least(abs(${profundidad}::int - cf.profundidad_desde),
                        abs(${profundidad}::int - cf.profundidad_hasta))),
              cf.fuente_id`;
  const cubren = filasEnteras(filas, "fuentes del nivel").filter((f) => f.cubre);
  return (cubren.length > 0 ? cubren : filas).map((f) => f.fuente_id);
}

/** Las tolerancias del catálogo (`geo.resolucion`), de la más gruesa a la más fina. */
async function leerCatalogo(): Promise<number[]> {
  const filas = await sql<{ tolerancia: number }[]>`
    SELECT r.tolerancia FROM geo.resolucion r ORDER BY r.tolerancia DESC`;
  return filasEnteras(filas, "catálogo de resoluciones").map((f) => f.tolerancia);
}

/**
 * Lo que vale en el proceso una lectura que solo cambia con una migración o una carga (el catálogo de
 * resoluciones, las fuentes de un nivel de una cartografía) antes de volver a leerla, como la raíz de
 * la escalera (`VIGENCIA_RAIZ_MS`, `./jerarquiaVieja`). Un error no se guarda.
 */
const VIGENCIA_MS = 30_000;
const guardadas = new Map<string, { valor: Promise<unknown>; hasta: number }>();
function guardada<T>(clave: string, leer: () => Promise<T>): Promise<T> {
  const ahora = Date.now();
  const ya = guardadas.get(clave);
  if (ya && ahora < ya.hasta) return ya.valor as Promise<T>;
  const valor = leer();
  const esta = { valor, hasta: ahora + VIGENCIA_MS };
  guardadas.set(clave, esta);
  valor.catch(() => {
    if (guardadas.get(clave) === esta) guardadas.delete(clave);
  });
  return valor;
}

/** Olvida el catálogo y las fuentes guardadas (tests). */
export function olvidarGeometriaGuardada(): void {
  guardadas.clear();
}

/**
 * Los vértices de unas entidades a UNA tolerancia del catálogo, sumados sobre las fuentes: la cuenta de
 * `geo.puntos_resolucion` a esa resolución (sus filas y, de las que no la tienen, las nativas más
 * gruesas), sin pesar las demás. `null` si la tolerancia no está en el catálogo.
 */
async function leerPeso(
  fuentes: readonly string[],
  ids: readonly number[],
  tolerancia: number,
  fecha: string | null,
): Promise<number | null> {
  // Dos sumas por el índice de la tabla (fuente, resolución, entidad), sin un OR que lo impida: las
  // filas de esa resolución y las nativas de las más gruesas.
  const filas = await sql<{ resolucion: number | null; puntos: number | string | null; nativas: number | string | null }[]>`
    WITH t AS (SELECT r.id FROM geo.resolucion r WHERE r.tolerancia = ${tolerancia}::float8),
    e AS (SELECT ${ids as number[]}::bigint[] AS ids, ${fuentes as string[]}::text[] AS fuentes, ${fechaSql(fecha)} AS f)
    SELECT (SELECT t.id FROM t) AS resolucion,
           (SELECT coalesce(sum(x.n_puntos), 0)::bigint
              FROM geo.frontera_resolucion x, e
             WHERE x.fuente_id = ANY (e.fuentes) AND x.resolucion_id = (SELECT t.id FROM t)
               AND x.entidad_id = ANY (e.ids) AND x.vigencia @> e.f) AS puntos,
           (SELECT coalesce(sum(x.n_puntos), 0)::bigint
              FROM geo.frontera_resolucion x, e
             WHERE x.fuente_id = ANY (e.fuentes) AND x.nativa
               AND x.resolucion_id IN (SELECT r.id FROM geo.resolucion r WHERE r.tolerancia > ${tolerancia}::float8)
               AND x.entidad_id = ANY (e.ids) AND x.vigencia @> e.f) AS nativas`;
  const r = filaUnica(filas, "peso");
  return r.resolucion !== null ? Number(r.puntos ?? 0) + Number(r.nativas ?? 0) : null;
}

/**
 * Las unidades de una profundidad bajo una entidad (`leerHijas` de `./ubicaciones`, la misma consulta)
 * con su unidad en la cartografía (`propia`, `geo.entidad_en_cartografia`; sin la 171, la misma; `null`
 * si no está en ella): lo que antes eran dos viajes (las unidades y, aparte, su unidad en la
 * cartografía), en uno. La función solo se llama para las que no tienen fila propia en la jerarquía de
 * la cartografía (las que la 171 da por otra entidad): para las demás devuelve la misma, y llamarla en
 * cada fila con parámetros (sin plegar) costaba ~70 µs por unidad, 0,3 s en las secciones de Madrid
 * (fase 3, C8).
 */
function leerHijasConPropia(
  base: number | null,
  cartografia: string,
  profundidad: number,
  fecha: string | null,
  esquemaNivel: string | null,
  conCanonica: boolean,
): Promise<(FilaUbicacion & { propia: number | null })[]> {
  const propia = conCanonica
    ? sql`CASE WHEN EXISTS (SELECT 1 FROM geo.ubicacion_nivel x
                             WHERE x.cartografia_id = ${cartografia}::text AND x.entidad_id = h.entidad_id
                               AND x.vigencia @> ${fechaSql(fecha)})
               THEN h.entidad_id
               ELSE geo.entidad_en_cartografia(h.entidad_id, ${cartografia}::text, ${fecha}::date) END`
    : sql`h.entidad_id`;
  return sql<(FilaUbicacion & { propia: number | null })[]>`
    WITH ${reservaEsquemas(cartografia)}
    SELECT h.entidad_id, h.nombre, h.padre_id, h.profundidad, h.n_hijos, k.esquema, k.codigo, u.propia
      FROM reserva
      CROSS JOIN LATERAL geo.hijas_de(${base}::bigint, ${cartografia}::text, ${profundidad}::int,
                                      ${fecha}::date) h
      ${codigoDe(sql`h.entidad_id`, sql`${esquemaNivel}::text`, fecha)}
      CROSS JOIN LATERAL (SELECT ${propia} AS propia) u
     ORDER BY h.nombre, h.entidad_id`.then((filas) => filasEnteras(filas, "unidades"));
}

/**
 * Las unidades de `profundidad` bajo `base` que no cuelgan de ninguna unidad de `fueraDe` (las sueltas,
 * ver la cabecera), recorridas desde la base hacia abajo por `padre_id` (índice `(cartografia, padre)`)
 * sin entrar nunca en una unidad de `fueraDe`: el recorrido solo toca lo que no está bajo ellas (las 177
 * de Francia, en ~0,2 s; las 10 aldeas de la India fuera de sus estados, en ~40 ms), no el nivel entero
 * (649.707 en la India). Como mucho `limite` de las de `profundidad` (la consulta para en cuanto las
 * tiene). Devuelve la unidad de la cartografía de cada una (`propia`) y su fila (`FilaUbicacion`; con la
 * 171, la canónica y su padre canónico), o solo cuántas (`contar`).
 */
function recorridoSueltas(base: number, cartografia: string, profundidad: number, fueraDe: number, fecha: string | null, conCanonica: boolean): Fragmento {
  const enCartografia = conCanonica
    ? sql`coalesce(geo.entidad_en_cartografia(${base}::bigint, ${cartografia}::text, ${fecha}::date), ${base}::bigint)`
    : sql`${base}::bigint`;
  return sql`
    base AS MATERIALIZED (SELECT ${enCartografia} AS id),
    arbol AS (
      SELECT n.entidad_id, n.padre_id, n.profundidad
        FROM geo.ubicacion_nivel n, base
       WHERE n.cartografia_id = ${cartografia}::text AND n.padre_id = base.id AND n.vigencia @> ${fechaSql(fecha)}
         AND n.profundidad <> ${fueraDe}::int AND n.profundidad <= ${profundidad}::int
      UNION ALL
      SELECT h.entidad_id, h.padre_id, h.profundidad
        FROM arbol a
        JOIN geo.ubicacion_nivel h
          ON h.cartografia_id = ${cartografia}::text AND h.padre_id = a.entidad_id AND h.vigencia @> ${fechaSql(fecha)}
       WHERE a.profundidad < ${profundidad}::int AND h.profundidad <> ${fueraDe}::int AND h.profundidad <= ${profundidad}::int
    )`;
}

/** Cuántas sueltas hay, como mucho `limite` (ver `recorridoSueltas`). */
async function contarSueltas(
  base: number,
  cartografia: string,
  profundidad: number,
  fueraDe: number,
  fecha: string | null,
  conCanonica: boolean,
  limite: number,
): Promise<number> {
  const filas = await sql<{ n: number }[]>`
    WITH RECURSIVE ${recorridoSueltas(base, cartografia, profundidad, fueraDe, fecha, conCanonica)}
    SELECT count(*)::int AS n
      FROM (SELECT 1 FROM arbol WHERE arbol.profundidad = ${profundidad}::int LIMIT ${limite}) x`;
  return filaUnica(filas, "sueltas").n;
}

/** Las sueltas con su ficha, como las de `leerHijasConPropia` (ver `recorridoSueltas`). */
function leerSueltas(
  base: number,
  cartografia: string,
  profundidad: number,
  fueraDe: number,
  fecha: string | null,
  esquemaNivel: string | null,
  conCanonica: boolean,
): Promise<(FilaUbicacion & { propia: number })[]> {
  return sql<(FilaUbicacion & { propia: number })[]>`
    WITH RECURSIVE ${recorridoSueltas(base, cartografia, profundidad, fueraDe, fecha, conCanonica)},
    u AS (
      SELECT a.entidad_id AS propia,
             ${conCanonica ? sql`coalesce(e.canonica_id, e.id)` : sql`a.entidad_id`} AS entidad_id, e.nombre,
             ${conCanonica ? sql`coalesce(ep.canonica_id, ep.id)` : sql`a.padre_id`} AS padre_id,
             a.profundidad::int AS profundidad
        FROM (SELECT * FROM arbol WHERE arbol.profundidad = ${profundidad}::int LIMIT ${TOPE_UNIDADES + 1}) a
        JOIN geo.entidad e ON e.id = a.entidad_id
        ${conCanonica ? sql`LEFT JOIN geo.entidad ep ON ep.id = a.padre_id` : sql``}
    ), ${reservaEsquemas(cartografia)}
    SELECT u.entidad_id, u.propia, u.nombre, u.padre_id, u.profundidad,
           (SELECT count(*)::int FROM geo.ubicacion_nivel h
             WHERE h.cartografia_id = ${cartografia} AND h.padre_id = u.propia
               AND h.vigencia @> ${fechaSql(fecha)}) AS n_hijos,
           k.esquema, k.codigo
      FROM u
      CROSS JOIN reserva
      ${codigoDe(sql`u.entidad_id`, sql`${esquemaNivel}::text`, fecha)}
     ORDER BY u.nombre, u.propia`.then((filas) => filasEnteras(filas, "sueltas"));
}

/**
 * El ámbito como unidad de su propia profundidad (ver la cabecera, «El ámbito mismo»): su ficha como la
 * de una hija (`leerHijasConPropia`: su clave canónica `ambito`, su nombre, su padre, cuántas hijas tiene
 * y su código según la regla, con el esquema del nivel del dato de esa profundidad en el mundo de la
 * cartografía, el mismo que da `/api/ubicaciones` al ámbito) y `propia`, su unidad en la cartografía.
 * `null` si el ámbito no está en la cartografía a esa profundidad.
 */
async function leerUnidadMisma(
  ambito: number,
  propia: number,
  cartografia: string,
  profundidad: number,
  fecha: string | null,
  conCanonica: boolean,
): Promise<(FilaUbicacion & { propia: number }) | null> {
  const padre = sql`u.padre_id`;
  const filas = await sql<(FilaUbicacion & { propia: number })[]>`
    WITH ${reservaEsquemas(cartografia)},
    u AS (
      SELECT x.entidad_id, x.padre_id, x.profundidad
        FROM geo.ubicacion_nivel x
       WHERE x.cartografia_id = ${cartografia} AND x.entidad_id = ${propia}::bigint
         AND x.profundidad = ${profundidad}::int AND x.vigencia @> ${fechaSql(fecha)}
       LIMIT 1
    ), nivel AS (
      SELECT ne.esquema
        FROM geo.niveles_de(NULL::bigint, ${cartografia}::text, ${fecha}::date) n
        JOIN indicadores.nivel_esquema ne ON ne.nivel = n.nivel_dato
       WHERE n.profundidad = ${profundidad}::int
       LIMIT 1
    )
    SELECT ${ambito}::bigint AS entidad_id, e.nombre,
           ${conCanonica ? sql`geo.canonica(${padre})` : padre} AS padre_id, u.profundidad::int AS profundidad,
           (SELECT count(*)::int FROM geo.ubicacion_nivel h
             WHERE h.cartografia_id = ${cartografia} AND h.padre_id = u.entidad_id
               AND h.vigencia @> ${fechaSql(fecha)}) AS n_hijos,
           k.esquema, k.codigo, u.entidad_id AS propia
      FROM u
      JOIN geo.entidad e ON e.id = u.entidad_id
      CROSS JOIN reserva
      ${codigoDe(sql`${ambito}::bigint`, sql`(SELECT nivel.esquema FROM nivel)`, fecha)}`;
  const [r] = filasEnteras(filas, "el ámbito como unidad");
  return r ? { ...r, entidad_id: Number(r.entidad_id), propia: Number(r.propia) } : null;
}

/**
 * Lo que pesan unas entidades a cada tolerancia del catálogo, sumado sobre las fuentes
 * (`geo.puntos_resolucion`). Una entidad con contorno en dos fuentes contaría dos veces; hoy
 * no hay ninguna en una misma cartografía (comprobado en la BD del PC) y contar de más solo
 * engorda el presupuesto.
 */
async function leerPuntos(fuentes: readonly string[], ids: readonly number[], fecha: string | null): Promise<PuntosResolucion[]> {
  const filas = await sql<PuntosResolucion[]>`
    SELECT p.tolerancia, sum(p.unidades)::int AS unidades, sum(p.puntos)::bigint AS puntos
      FROM unnest(${fuentes as string[]}::text[]) AS f(id)
      CROSS JOIN LATERAL geo.puntos_resolucion(f.id, ${ids as number[]}::bigint[], NULL::geometry, ${fecha}::date) p
     GROUP BY p.tolerancia
     ORDER BY p.tolerancia DESC`;
  return filasEnteras(filas, "puntos").map((f) => ({ tolerancia: f.tolerancia, unidades: Number(f.unidades), puntos: Number(f.puntos) }));
}

/**
 * El GeoJSON de una geometría de la 170: `Polygon` si es de una pieza, como lo daban las rutas
 * viejas de España.
 */
const geojsonDe = (g: Fragmento): Fragmento => sql`
  ST_AsGeoJSON(CASE WHEN ST_NumGeometries(${g}) = 1 THEN ST_GeometryN(${g}, 1) ELSE ${g} END, 6)`;

/** Un fragmento SQL. */
type FragmentoSql = Fragmento;

/**
 * El contorno de unas entidades a una tolerancia del catálogo (`geo.geometria_resolucion`), con su
 * GeoJSON (`geojsonDe`: `Polygon` si es de una pieza). (Hasta la fase 3, C14a, también la leían los
 * adaptadores de la forma vieja, con su propio GeoJSON, un bbox o las entidades en una CTE.)
 */
function leerGeometria(
  fuentes: readonly string[],
  ids: readonly number[] | null,
  tolerancia: number,
  fecha: string | null,
): Promise<FilaGeom[]> {
  const lista: FragmentoSql = sql`${ids as number[] | null}::bigint[]`;
  return sql<FilaGeom[]>`
    SELECT g.entidad_id, g.frontera_id, f.orden::int AS orden, g.n_puntos,
           ${geojsonDe(sql`g.geom`)} AS geojson
      FROM unnest(${fuentes as string[]}::text[]) WITH ORDINALITY AS f(id, orden)
      CROSS JOIN LATERAL geo.geometria_resolucion(f.id, ${tolerancia}::float8, ${lista}, ${sql`NULL::geometry`}, ${fecha}::date) g`.then(
    (filas) => filasEnteras(filas, "geometría"),
  );
}

/**
 * Las unidades de un nivel (bajo `base`) cuyo contorno toca el bbox, con su ficha y los vértices
 * de su contorno a `tolerancia`, sin el contorno: la geometría se lee después, por entidades, a la
 * tolerancia que quepa. Como mucho `TOPE_UNIDADES + 1` filas, para que un bbox enorme no llene la
 * memoria de la web. La regla del bbox, de la lectora; de `geo.ubicacion_nivel`, que la unidad sea
 * del nivel y esté bajo la base (o la base sea el mundo); su ficha, como la de `geo.hijas_de`. Con
 * la 171, la base se busca por su unidad en la cartografía y la unidad y su padre salen canónicos.
 *
 * La base, una vez (`MATERIALIZED`: si no, Postgres evalúa sus funciones en cada fila del nivel, y
 * en las ~2.400 secciones de un bbox de Madrid eran 0,45 s); la canónica de la unidad y la de su
 * padre, de su fila de `geo.entidad` (lo mismo que `geo.canonica`, que no se expande en línea y,
 * llamada por fila, eran otros 0,07 s; fase 3, C8).
 */
function leerEnBbox(
  base: number | null,
  cartografia: string,
  profundidad: number,
  fuentes: readonly string[],
  bbox: BBox,
  tolerancia: number,
  fecha: string | null,
  esquemaNivel: string | null,
  conCanonica: boolean,
): Promise<FilaBbox[]> {
  const [oeste, sur, este, norte] = bbox;
  const enCartografia = conCanonica
    ? sql`coalesce(geo.entidad_en_cartografia(${base}::bigint, ${cartografia}::text, ${fecha}::date), ${base}::bigint)`
    : sql`${base}::bigint`;
  return sql<FilaBbox[]>`
    WITH g AS (
      SELECT f.orden::int AS orden, x.entidad_id, x.frontera_id, x.n_puntos
        FROM unnest(${fuentes as string[]}::text[]) WITH ORDINALITY AS f(id, orden)
        CROSS JOIN LATERAL geo.geometria_resolucion(
          f.id, ${tolerancia}::float8, NULL::bigint[],
          ST_MakeEnvelope(${oeste}::float8, ${sur}::float8, ${este}::float8, ${norte}::float8, 4326),
          ${fecha}::date) x
    ), base AS MATERIALIZED (
      SELECT ${enCartografia} AS id,
             (${base}::bigint IS NULL
              OR geo.profundidad_de(${base}::bigint, ${cartografia}::text)
                 = geo.profundidad_de(NULL::bigint, NULL::text)) AS todo
    ), u AS (
      SELECT g.orden, g.entidad_id AS propia,
             ${conCanonica ? sql`coalesce(e.canonica_id, e.id)` : sql`g.entidad_id`} AS entidad_id, g.frontera_id,
             g.n_puntos, e.nombre, ${conCanonica ? sql`coalesce(ep.canonica_id, ep.id)` : sql`n.padre_id`} AS padre_id,
             n.profundidad::int AS profundidad
        FROM g
        CROSS JOIN base
        JOIN geo.ubicacion_nivel n
          ON n.cartografia_id = ${cartografia} AND n.entidad_id = g.entidad_id
         AND n.profundidad = ${profundidad}::int AND n.vigencia @> ${fechaSql(fecha)}
        JOIN geo.entidad e ON e.id = g.entidad_id
        ${conCanonica ? sql`LEFT JOIN geo.entidad ep ON ep.id = n.padre_id` : sql``}
       WHERE base.todo OR base.id = ANY (n.camino)
       ORDER BY e.nombre, g.entidad_id
       LIMIT ${TOPE_UNIDADES + 1}
    ), ${reservaEsquemas(cartografia)}
    SELECT u.entidad_id, u.propia, u.nombre, u.padre_id, u.profundidad,
           (SELECT count(*)::int FROM geo.ubicacion_nivel h
             WHERE h.cartografia_id = ${cartografia} AND h.padre_id = u.propia
               AND h.vigencia @> ${fechaSql(fecha)}) AS n_hijos,
           k.esquema, k.codigo, u.frontera_id, u.orden, u.n_puntos
      FROM u
      CROSS JOIN reserva
      ${codigoDe(sql`u.entidad_id`, sql`${esquemaNivel}::text`, fecha)}
     ORDER BY u.nombre, u.propia`.then((filas) => filasEnteras(filas, "unidades en el bbox"));
}

/** De cada entidad, un contorno: el de la primera fuente y, en ella, la primera frontera. */
function unoPorEntidad<T extends Omit<FilaGeom, "geojson">>(filas: readonly T[]): Map<number, T> {
  const out = new Map<number, T>();
  for (const f of filas) {
    const ya = out.get(f.entidad_id);
    if (!ya || f.orden < ya.orden || (f.orden === ya.orden && f.frontera_id < ya.frontera_id)) out.set(f.entidad_id, f);
  }
  return out;
}

const sumaPuntos = (filas: Iterable<{ n_puntos: number }>) => {
  let n = 0;
  for (const f of filas) n += f.n_puntos;
  return n;
};

/** La cabecera de la colección (todo menos `features`), como texto JSON sin cerrar. */
function cabecera(c: { id: string; conFecha: boolean }, nivel: number | null, tolerancia: number | null): string {
  return (
    `{"type":"FeatureCollection","cartografia":${JSON.stringify(c)},` +
    `"nivel":${JSON.stringify(nivel === null ? null : String(nivel))},"tolerancia":${JSON.stringify(tolerancia)}`
  );
}

/**
 * La colección con las unidades en su orden y sus contornos. Se compone como texto: la
 * geometría llega de Postgres ya en GeoJSON y no se parsea (ver la cabecera de `getGeom*` en
 * `lib/queries.ts`).
 */
function coleccion(
  c: { id: string; conFecha: boolean },
  nivel: number,
  tolerancia: number,
  unidades: readonly FilaUbicacion[],
  contornos: ReadonlyMap<number, FilaGeom>,
  nombre: (u: FilaUbicacion) => string,
  soberania: ReadonlyMap<number, SoberaniaDeUnidad> | null = null,
): string {
  const features: string[] = [];
  for (const u of unidades) {
    const g = contornos.get(u.entidad_id);
    if (!g) continue;
    // Soberanía de hoy (fase 6, H11; `./soberania`): solo en los territorios dependientes.
    const s = soberania?.get(u.entidad_id)?.soberano ? soberania.get(u.entidad_id) : undefined;
    const props = {
      clave: claveDeEntidad(u.entidad_id),
      nombre: nombre(u),
      codigo: u.codigo,
      esquema: u.esquema,
      padre: u.padre_id === null ? null : claveDeEntidad(u.padre_id),
      nHijos: u.n_hijos,
      profundidad: u.profundidad,
      ...(s ? { soberano: s.soberano, relacion: s.relacion } : {}),
    };
    features.push(
      `{"type":"Feature","id":${JSON.stringify(u.entidad_id)},"properties":${JSON.stringify(props)},"geometry":${g.geojson}}`,
    );
  }
  return `${cabecera(c, nivel, tolerancia)},"features":[${features.join(",")}]}`;
}

/**
 * La respuesta de una cartografía con fecha: la de `geo.fronteras_en` (`./fronterasEn`), con el `id` de su entidad.
 * Su `clave` es la del mapa: la de la entidad en OpenHistoricalMap y el código en la fuente en una
 * interpretación. Hasta C14b esta iba con el nombre de antes y la de la entidad aparte, en `clave`;
 * esa sale: ya está en `id` y en `entidad_id`.
 */
async function geometriaConFecha(
  p: PeticionGeom,
  cartografia: string,
  ambito: number | null,
): Promise<ResultadoGeom> {
  if (ambito !== null || p.padre !== null || p.bbox !== null || (p.nivel !== null && p.nivel !== 0)) {
    return fallo(400, "bad_request", `la cartografía ${cartografia} solo dibuja los países del mundo: sin ámbito, padre ni bbox, y nivel 0`);
  }
  if (p.fecha === null) {
    return fallo(400, "bad_request", `la cartografía ${cartografia} tiene fecha: exige un año (asOf)`);
  }
  // Los países del mundo en la cartografía de defecto: su lado da la tolerancia, y su nivel del
  // dato es el del catálogo de fronteras (`/api/geom/fuentes`, con su filtro de licencias).
  const [paises, catalogo] = await Promise.all([
    leerNiveles(null, null, null).then((n) => n.find((x) => x.profundidad === 0)),
    leerCatalogo(),
  ]);
  const fuente = paises?.nivel_dato ? await resolverFuenteFronteras(paises.nivel_dato, cartografia) : null;
  if (fuente !== cartografia) {
    return fallo(400, "bad_request", `la cartografía ${cartografia} no tiene geometría servible`);
  }
  const t = toleranciaGeom({ lado: ladoNivel(paises?.area_km2, paises?.n_unidades), catalogo, puntos: null });
  if (!t.ok) throw new Error("toleranciaGeom sin presupuesto no falla");
  // La interpretación propia que dibuja, si la tiene (la declara el catálogo de cartografías); sin
  // ella, la del modelo. Las dos salen de `geo.fronteras_en`, cada una con su forma de siempre.
  const deInterp = cartografiaConFecha(cartografia)?.interpretacion ?? null;
  const interpretacion = deInterp !== null;
  const pedida = { cartografia, fecha: p.fecha, tolerancia: t.tolerancia, lang: p.locale };
  const [texto, noComercial] = await Promise.all([
    deInterp !== null ? fronterasDeInterpretacion(pedida, deInterp) : fronterasDelModelo(pedida),
    interpretacion ? esInterpretacionNoComercial(cartografia) : Promise.resolve(false),
  ]);
  // Pocas features (los países de un año): se puede parsear para ponerles la entidad.
  const fc = JSON.parse(texto) as { type: string; features: { id: unknown; properties: Record<string, unknown> }[] };
  // Soberanía de hoy y país de hoy de cada entidad (fase 6, H11; `./soberania`), solo en OpenHistoricalMap:
  // las interpretaciones no toman color de atlas.
  const ents = fc.features.flatMap((f) => (typeof f.properties.entidad_id === "number" ? [f.properties.entidad_id] : []));
  const soberania = interpretacion ? null : await soberaniaDe(ents, true);
  for (const f of fc.features) {
    const e = f.properties.entidad_id;
    if (typeof e === "number") f.id = e;
    const s = soberania && typeof e === "number" ? soberania.get(e) : undefined;
    if (s?.soberano) f.properties.soberano = s.soberano;
    if (s?.paisActual) f.properties.paisActual = s.paisActual;
  }
  const { type, ...resto } = fc;
  const salida = { type, cartografia: { id: cartografia, conFecha: true }, nivel: "0", tolerancia: t.tolerancia, ...resto };
  return { ok: true, noComercial, vacia: fc.features.length === 0, fc: JSON.stringify(salida) };
}

/**
 * El ámbito como una sola unidad (ver la cabecera, «El ámbito mismo»), si `profundidad` es la suya en
 * la cartografía; `null` si no (la petición sigue su camino: un nivel que no existe, vacío). Su
 * tolerancia, la del lado de su primer nivel (`primero`) si cabe en el presupuesto; si no cabe, o no
 * tiene niveles debajo, la más fina que quepa (su contorno pesado entero, como cualquier nivel).
 */
async function ambitoComoUnidad(
  ctx: FilaContexto & { ambito: number },
  c: string,
  profundidad: number,
  primero: FilaNivel | null,
  p: PeticionGeom,
): Promise<ResultadoGeom | null> {
  const conCanonica = ctx.canonica === true;
  const { ambito: propia } = await enLaCartografia(ctx, c, p.fecha);
  const unidad = await leerUnidadMisma(ctx.ambito, propia ?? ctx.ambito, c, profundidad, p.fecha, conCanonica);
  if (!unidad) return null;
  const [fuentes, catalogo] = await Promise.all([
    guardada(`fuentes|${c}|${profundidad}`, () => fuentesDeNivel(c, profundidad)),
    guardada("catalogo", leerCatalogo),
  ]);
  const ids = [unidad.propia];
  const lado = primero ? ladoNivel(primero.area_km2, primero.n_unidades) : null;
  // El encuadre, el del ámbito entero (el de su primer nivel): el mismo que el de sus hijas.
  const extension = primero ? ladoAmbito(primero.area_km2) : null;
  const porLado = toleranciaGeom({ lado, catalogo, puntos: null, extension });
  if (!porLado.ok) throw new Error("toleranciaGeom sin presupuesto no falla");
  let tolerancia = porLado.tolerancia;
  const peso = lado !== null ? await leerPeso(fuentes, ids, tolerancia, p.fecha) : null;
  if (peso === null || peso > PRESUPUESTO_VERTICES) {
    const t = toleranciaGeom({ lado, catalogo, puntos: await leerPuntos(fuentes, ids, p.fecha), extension });
    if (!t.ok) return fallo(400, "demasiada_geometria", t.mensaje, { puntos: t.puntos, tope: t.tope, nivel: String(profundidad) });
    tolerancia = t.tolerancia;
  }
  const catalogoListo = asegurarCatalogo(p.locale);
  const [contornos, soberania] = await Promise.all([
    leerGeometria(fuentes, ids, tolerancia, p.fecha).then((g) =>
      unoPorEntidad(aCanonicas(g, new Map([[unidad.propia, unidad.entidad_id]]))),
    ),
    soberaniaDe([unidad.entidad_id], false),
  ]);
  await catalogoListo;
  const nombre = (u: FilaUbicacion) =>
    p.locale === "es" ? u.nombre : nombreDeUbicacion(u.nombre, u.esquema, u.codigo, p.locale);
  return {
    ok: true,
    noComercial: false,
    vacia: !contornos.has(unidad.entidad_id),
    fc: coleccion({ id: c, conFecha: false }, profundidad, tolerancia, [unidad], contornos, nombre, soberania),
  };
}

/** La respuesta del camino general de `/api/geom`, o por qué no la hay. */
/**
 * LAS UNIDADES DE UN BBOX, sin su contorno: la regla de la capa del encuadre (ver POR BBOX en la
 * cabecera). Un bbox donde caben más de `TOPE_UNIDADES` unidades típicas del nivel no se mira; uno del
 * que salen más, tampoco. La tolerancia, la del lado del nivel (la lectora decide con ella qué contorno
 * toca el bbox). La comparten la geometría (`leerGeometriaGeneral`) y el dato del encuadre
 * (`entidadesEnBbox`): las mismas unidades para la misma caja.
 */
async function filasDelBbox(x: {
  base: number | null;
  cartografia: string;
  profundidad: number;
  nivel: FilaNivel;
  fuentes: readonly string[];
  catalogo: readonly number[];
  bbox: BBox;
  fecha: string | null;
  conCanonica: boolean;
}): Promise<
  | { ok: true; filas: FilaBbox[]; pesos: Map<number, FilaBbox>; porLado: { ok: true; tolerancia: number } }
  | Extract<ResultadoGeom, { ok: false }>
> {
  const lado = ladoNivel(x.nivel.area_km2, x.nivel.n_unidades);
  const excesivo = bboxExcesivo(x.bbox, lado);
  if (excesivo) return fallo400(excesivo, x.profundidad);
  const porLado = toleranciaGeom({ lado, catalogo: x.catalogo, puntos: null });
  if (!porLado.ok) throw new Error("toleranciaGeom sin presupuesto no falla");
  const filas = await leerEnBbox(x.base, x.cartografia, x.profundidad, x.fuentes, x.bbox, porLado.tolerancia, x.fecha, x.nivel.esquema, x.conCanonica);
  const pesos = unoPorEntidad(filas);
  if (pesos.size > TOPE_UNIDADES || filas.length > TOPE_UNIDADES) {
    return fallo400(`más de ${TOPE_UNIDADES} unidades en el bbox; pide uno más pequeño`, x.profundidad);
  }
  return { ok: true, filas, pesos, porLado };
}

/** El 400 de un bbox con demasiadas unidades. */
function fallo400(mensaje: string, profundidad: number): Extract<ResultadoGeom, { ok: false }> {
  return { ok: false, estado: 400, error: "demasiadas_unidades", mensaje, detalle: { tope: TOPE_UNIDADES, nivel: String(profundidad) } };
}

/**
 * Las entidades (canónicas) de las unidades de la profundidad `nivel` bajo `ambito` cuyo contorno toca
 * `bbox`: las MISMAS que sirve `leerGeometriaGeneral` con ese bbox (`filasDelBbox`: la misma lectora, la
 * misma tolerancia y los mismos topes), sin leer su contorno. Para el dato de la capa del encuadre
 * (`/api/datos` con `bbox`, fase 5, P6a4: las secciones de la pantalla), que pinta esas unidades. Solo
 * las cartografías sin fecha (las de la capa del encuadre); con fecha, un 400.
 */
export async function entidadesEnBbox(p: {
  ambito: string | null;
  cartografia: string | null;
  nivel: number;
  bbox: BBox;
  fecha: string | null;
}): Promise<{ ok: true; entidades: number[] } | Extract<ResultadoGeom, { ok: false }>> {
  const ctx = await leerContexto({ ambito: p.ambito, padre: null, cartografia: p.cartografia, fecha: p.fecha });
  if (!ctx.elegida_ok) return fallo(400, "bad_request", `cartografía desconocida: ${p.cartografia}`) as Extract<ResultadoGeom, { ok: false }>;
  if (p.ambito !== null && ctx.ambito === null) return fallo(404, "not_found", `ámbito no encontrado: ${p.ambito}`) as Extract<ResultadoGeom, { ok: false }>;
  if (ctx.cartografia === null) return fallo(404, "not_found", "no hay ninguna cartografía") as Extract<ResultadoGeom, { ok: false }>;
  const c = ctx.cartografia;
  if (ctx.con_fecha) return fallo(400, "bad_request", `la cartografía ${c} tiene fecha: sin bbox`) as Extract<ResultadoGeom, { ok: false }>;
  const nivel = (await leerNiveles(ctx.ambito, c, p.fecha)).find((n) => n.profundidad === p.nivel);
  if (!nivel) return { ok: true, entidades: [] };
  const [fuentes, catalogo] = await Promise.all([
    guardada(`fuentes|${c}|${p.nivel}`, () => fuentesDeNivel(c, p.nivel)),
    guardada("catalogo", leerCatalogo),
  ]);
  const enBbox = await filasDelBbox({
    base: ctx.ambito, cartografia: c, profundidad: p.nivel, nivel, fuentes, catalogo, bbox: p.bbox, fecha: p.fecha, conCanonica: ctx.canonica === true,
  });
  if (!enBbox.ok) return enBbox;
  return { ok: true, entidades: [...enBbox.pesos.keys()] };
}

export async function leerGeometriaGeneral(p: PeticionGeom): Promise<ResultadoGeom> {
  // Las sueltas, solo bajo un ámbito, sin padre ni bbox (la profundidad, más abajo, con sus niveles).
  if (p.fueraDe != null && (p.ambito === null || p.padre !== null || p.bbox !== null)) {
    return fallo(400, "bad_request", "fuera va con un ámbito, sin padre ni bbox");
  }
  const ctx = await leerContexto(p);
  if (!ctx.elegida_ok) return fallo(400, "bad_request", `cartografía desconocida: ${p.cartografia}`);
  if (p.ambito !== null && ctx.ambito === null) return fallo(404, "not_found", `ámbito no encontrado: ${p.ambito}`);
  if (p.padre !== null && ctx.padre === null) return fallo(404, "not_found", `padre no encontrado: ${p.padre}`);
  if (ctx.cartografia === null) return fallo(404, "not_found", "no hay ninguna cartografía");
  const c = ctx.cartografia;
  if (ctx.con_fecha) return geometriaConFecha(p, c, ctx.ambito);

  // El nivel y su recuento, del padre si lo hay (y está dentro del ámbito, por sus unidades en la
  // cartografía); si no, del ámbito.
  const { padre } = ctx;
  const base = padre ?? ctx.ambito;
  const [niveles, dentro] = await Promise.all([
    leerNiveles(base, c, p.fecha),
    padre === null
      ? true
      : enLaCartografia(ctx, c, p.fecha).then((x) => padreDentro(x.padre ?? padre, x.ambito, c, p.fecha)),
  ]);
  if (!dentro) return fallo(400, "bad_request", `el padre ${p.padre} no está dentro del ámbito en la cartografía ${c}`);
  const profundidad = p.nivel ?? niveles[0]?.profundidad ?? null;
  const nivel: FilaNivel | undefined = niveles.find((n) => n.profundidad === profundidad);
  const cart = { id: c, conFecha: false };
  if (!nivel && profundidad !== null && padre === null && p.bbox === null && ctx.ambito !== null) {
    const misma = await ambitoComoUnidad({ ...ctx, ambito: ctx.ambito }, c, profundidad, niveles[0] ?? null, p);
    if (misma) return misma;
  }
  if (!nivel || profundidad === null) {
    return { ok: true, noComercial: false, vacia: true, fc: `${cabecera(cart, profundidad, null)},"features":[]}` };
  }
  // Las sueltas (`fueraDe`): bajo un ámbito, sin padre ni bbox, de una profundidad entre la del primer
  // nivel bajo él y la del nivel. El tope, con las que son (`contarSueltas`, que para en el tope + 1),
  // antes de leer nada más: no el del nivel entero, que es el que obliga a repartir.
  const fueraDe = p.fueraDe ?? null;
  const primeraBajo = Math.min(...niveles.map((n) => n.profundidad));
  if (fueraDe !== null && (base === null || fueraDe >= profundidad || fueraDe < primeraBajo)) {
    return fallo(400, "bad_request", "fuera va con una profundidad entre la del primer nivel bajo el ámbito y la del nivel");
  }
  const falta = fueraDe === null ? faltaAcotar(nivel.n_unidades, p.bbox !== null) : null;
  if (falta) {
    return fallo(400, "demasiadas_unidades", falta, { n: nivel.n_unidades, tope: TOPE_UNIDADES, nivel: String(profundidad) });
  }
  if (fueraDe !== null && base !== null) {
    const n = await contarSueltas(base, c, profundidad, fueraDe, p.fecha, ctx.canonica === true, TOPE_UNIDADES + 1);
    if (n > TOPE_UNIDADES) {
      return fallo(400, "demasiadas_unidades", `más de ${TOPE_UNIDADES} unidades fuera del nivel ${fueraDe}; pídelas por padre o por bbox`, {
        tope: TOPE_UNIDADES,
        nivel: String(profundidad),
      });
    }
  }

  const conCanonica = ctx.canonica === true;
  const [fuentes, catalogo] = await Promise.all([
    guardada(`fuentes|${c}|${profundidad}`, () => fuentesDeNivel(c, profundidad)),
    guardada("catalogo", leerCatalogo),
  ]);
  const lado = ladoNivel(nivel.area_km2, nivel.n_unidades);
  const catalogoListo = asegurarCatalogo(p.locale);
  const nombre = (u: FilaUbicacion) =>
    p.locale === "es" ? u.nombre : nombreDeUbicacion(u.nombre, u.esquema, u.codigo, p.locale);

  let unidades: FilaUbicacion[];
  let tolerancia: number;
  let contornos: Map<number, FilaGeom>;
  if (p.bbox !== null) {
    // Por bbox: primero qué unidades y cuánto pesan a la tolerancia del lado (sin geometría); si
    // no caben, la que quepa; y después su contorno, por entidades. Un bbox donde caben más de
    // 20.000 unidades típicas no se mira; uno del que salen más, tampoco.
    const enBbox = await filasDelBbox({ base, cartografia: c, profundidad, nivel, fuentes, catalogo, bbox: p.bbox, fecha: p.fecha, conCanonica });
    if (!enBbox.ok) return enBbox;
    const { filas, pesos, porLado } = enBbox;
    unidades = [...new Map(filas.map((f) => [f.entidad_id, f])).values()];
    // La geometría, por la entidad de la cartografía (la que dio la lectora).
    const propias = new Map(filas.map((f) => [f.propia, f.entidad_id]));
    const ids = [...propias.keys()];
    tolerancia = porLado.tolerancia;
    if (sumaPuntos(pesos.values()) > PRESUPUESTO_VERTICES) {
      const t = toleranciaGeom({ lado, catalogo, puntos: await leerPuntos(fuentes, ids, p.fecha) });
      if (!t.ok) return fallo(400, "demasiada_geometria", t.mensaje, { puntos: t.puntos, tope: t.tope, nivel: String(profundidad) });
      tolerancia = t.tolerancia;
    }
    contornos = ids.length > 0 ? unoPorEntidad(aCanonicas(await leerGeometria(fuentes, ids, tolerancia, p.fecha), propias)) : new Map();
  } else {
    // `geo.hijas_de` da la canónica (desde la 171); la geometría va por la de la cartografía (la
    // `propia` de cada una, en la misma consulta).
    const conPropia =
      fueraDe !== null && base !== null
        ? await leerSueltas(base, c, profundidad, fueraDe, p.fecha, nivel.esquema, conCanonica)
        : await leerHijasConPropia(base, c, profundidad, p.fecha, nivel.esquema, conCanonica);
    unidades = conPropia;
    const propias = new Map<number, number>();
    for (const u of conPropia) if (u.propia !== null) propias.set(Number(u.propia), u.entidad_id);
    const ids = [...propias.keys()];
    // La del lado del nivel (o la del encuadre del ámbito entero, `resolucion.ts`), si cabe en el
    // presupuesto (ver la cabecera); si no, la que quepa. Las sueltas no son un ámbito entero: sin
    // encuadre.
    const extension = fueraDe === null ? ladoAmbito(nivel.area_km2) : null;
    const porLado = toleranciaGeom({ lado, catalogo, puntos: null, extension });
    if (!porLado.ok) throw new Error("toleranciaGeom sin presupuesto no falla");
    const peso = lado !== null && ids.length > 0 ? await leerPeso(fuentes, ids, porLado.tolerancia, p.fecha) : null;
    if (ids.length === 0 || (peso !== null && peso <= PRESUPUESTO_VERTICES)) {
      tolerancia = porLado.tolerancia;
    } else {
      const t = toleranciaGeom({ lado, catalogo, puntos: await leerPuntos(fuentes, ids, p.fecha), extension });
      if (!t.ok) return fallo(400, "demasiada_geometria", t.mensaje, { puntos: t.puntos, tope: t.tope, nivel: String(profundidad) });
      tolerancia = t.tolerancia;
    }
    contornos = ids.length > 0 ? unoPorEntidad(aCanonicas(await leerGeometria(fuentes, ids, tolerancia, p.fecha), propias)) : new Map();
  }
  // La soberanía de hoy, solo en las colecciones del mundo (los territorios dependientes son unidades
  // de su primer nivel; bajo un ámbito, no se pregunta: una llamada por unidad, `./soberania`).
  const soberania = base === null ? await soberaniaDe(unidades.map((u) => u.entidad_id), false) : null;
  await catalogoListo;
  const vacia = !unidades.some((u) => contornos.has(u.entidad_id));
  return { ok: true, noComercial: false, vacia, fc: coleccion(cart, profundidad, tolerancia, unidades, contornos, nombre, soberania) };
}
