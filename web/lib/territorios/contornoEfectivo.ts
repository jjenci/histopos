// ─────────────────────────────────────────────────────────────────────────────
// El contorno EFECTIVO de una ubicación en el escenario, por entidad y cartografía (generalización,
// fase 3, S10): lo que sirve `GET /api/geom/efectiva` (contrato en `lib/core/contornoEfectivo.ts`).
//
// Cuando el escenario mueve una ubicación de padre, el contorno del padre que la pierde y el del
// que la recibe cambian. Se calcula AQUÍ, en PostGIS, y no en el cliente por dos razones que se
// comprobaron en la BD:
//   · la disolución en cliente (`poligonoDeFeatures`) exige vértices compartidos exactos, y
//     `/api/geom` simplifica cada polígono POR SEPARADO y con una tolerancia por nivel: las piezas
//     no casan entre sí ni con sus vecinas, y la unión sale con costuras;
//   · unir en servidor deja simplificar el RESULTADO una sola vez, con la tolerancia del nivel del
//     padre, que es la misma con la que ya están dibujados sus vecinos.
//
// geometría = ST_Difference( ST_Union(base, ∪con), ∪sin )
//   · base = el contorno de la ubicación (ninguno si es una unidad virtual, `VIR:`);
//   · ∪sin / ∪con = unión de las piezas que pierde / gana, de cualquier profundidad.
//
// ORDEN: primero se SUMA lo que gana y después se RESTA lo que pierde, y no al revés. El cliente
// pide para cada padre el origen EFECTIVO de sus piezas: si Burgos pasa a La Rioja y Treviño (que
// cuelga de Burgos) pasa a Álava, para La Rioja pide `con = Burgos` y `sin = Treviño`. Restando
// primero y sumando después, la unión de Burgos devolvía Treviño a La Rioja mientras el País Vasco
// también lo reclamaba; con este orden lo que se resta gana siempre, que es lo que dice el
// escenario (el destino más específico manda).
//
// POR ENTIDAD Y CARTOGRAFÍA. La ubicación y sus piezas son claves (`id:N`, `esquema:codigo`,
// `nivel:codigo`) que resuelve `geo.ubicacion_de`; la cartografía es la pedida o, si no, la de la
// ubicación (`geo.cartografia_de`; con una virtual, la de su primera pieza). Cada una se busca por
// su unidad en la cartografía (`geo.entidad_en_cartografia`, migración 171; sin ella, la misma) y
// su profundidad es la de `geo.ubicacion_nivel`: una pieza ha de estar en la cartografía y por
// debajo de la ubicación (o de la profundidad que se declare para una virtual). Sin tablas por
// nivel ni una escalera escrita: Francia con CGAZ y España con el IGN van por el mismo camino.
//
// QUÉ GEOMETRÍA. La de la frontera de cada unidad en la fuente de la cartografía para su
// profundidad (`fuentesDeNivel`, la regla de `/api/geom` general: en el IGN, las líneas límite en
// 1-3 y el seccionado del INE en 4; en CGAZ, CGAZ en 1-2 y gbOpen en 3-5; por encima de todos los
// rangos, la más cercana), de `geo.entidad_frontera`: su `geom_simple` si la tiene y, si no, la
// cruda, que es la geometría de trabajo con la que la BD mide cada frontera (`area_km2`, 113). Así
// sale la que usaba la ruta antes de S10: en España la cruda (pocos polígonos, cientos de miles de
// vértices en total; simplificarla antes de restar solo añadiría desajustes) y en el mundo la
// materializada (`geom_simple`, la de `world.country_boundary` a 0,05 y la de cada división a su
// tolerancia de carga: la cruda son 9,7 M de vértices y restar sobre ella cuesta decenas de
// segundos). En las subregiones es además exacta: su frontera (la 170 la copia de
// `world.subregion_boundary`) es la unión de las `geom_simple` de sus países, así que restar un país
// no deja restos. NO se lee `geo.frontera_resolucion` (170): simplificar cada pieza antes de unir
// cambia el resultado. Medido con las peticiones de la red de paridad (11 contornos dorados): leer
// todo a la tolerancia del resultado cambia la geometría en 7 y el número de vértices en 4 (la
// subregión 039 sin Portugal, 1.698 → 1.681; Francia sin Córcega, 1.351 → 1.355; la nación sin
// Cataluña; Burgos sin una sección, 58 → 54); a la más fina del catálogo, en 5; con la geometría de
// trabajo, en ninguna. Vuelto a medir en C10 (2026-11-21) sobre ocho contornos de escenario a la
// tolerancia del resultado (la resolución del catálogo que no la pasa): ninguno sale igual (de 2,6 km²
// distintos en Burgos sin Treviño a 5.097 km² en La Rioja con Burgos; Burgos sin una sección se queda
// vacío: el municipio no tiene esa resolución) y en caliente no es más rápido (0,7 s España, 40 ms
// Francia, 2-9 ms una comunidad, igual que hoy). Queda para la fase 7.
//
// LOS NIVELES NO SON TESELAS EXACTAS UNOS DE OTROS (medido en la BD de desarrollo): la provincia de
// Burgos menos la unión de sus municipios deja 432 km² (y los municipios se salen 45 km² de la
// provincia); CyL menos la unión de sus provincias deja ~430 km² en 288 trozos; en el mundo, España
// (geom_simple a 0,05) menos sus ADM1 (0,01) deja 519 trozos. Restar una pieza de OTRA profundidad o
// cartografía deja por tanto «restos» pegados al borde de la pieza que no son territorio del padre
// sino diferencia de cartografías. Se limpian dos clases de resto, y solo los que TOCAN la pieza
// quitada (`sin`) o añadida (`con`), de modo que un islote legítimo del padre, lejos del corte,
// nunca se pierde:
//   · pequeños en términos relativos: menos del 0,05 % del área del padre, con un tope de 30 km² (la
//     mayor discrepancia medida fue de 22,7 km² entre CyL y Burgos);
//   · finos en términos de la simplificación: los que desaparecen al encoger el polígono la
//     tolerancia pedida (ancho < 2·tolerancia), que de todos modos se dibujarían como una línea.
//     Solo se mira en restos de menos del 5 % del padre.
// Los HUECOS que deja unir piezas de cartografías distintas se rellenan ANTES de restar (primero se
// compone el padre ampliado, luego se le quita lo que pierde), con el mismo criterio y pegados a
// `con`; los restos de la resta se juzgan contra `sin`. Sin `sin` ni `con` no se limpia nada: se
// sirve el padre tal cual (simplificado).
//
// `ST_SnapToGrid(1e-6)` (~10 cm) antes de operar: casa vértices casi coincidentes de polígonos que
// vienen de ficheros distintos y evita las astillas de 1e-9 grados que produce la resta sobre
// coordenadas casi iguales; `ST_MakeValid` porque el snap puede invalidar polígonos muy finos y
// PostGIS lanza TopologyException si opera sobre inválidos.
//
// LOS RESTOS SE JUZGAN CON EL ÁREA DEL PADRE CALCULADA UNA VEZ (`resta` es MATERIALIZED, fase 3,
// C10). Sin eso Postgres metía la CTE en el filtro de `partes` y recalculaba `ST_Area` de la base
// entera (España en el IGN: 5.167 polígonos) por cada trozo: con una pieza que solo SUMA (`sin`
// vacío, así que `ST_Intersects(d.geom, NULL)` es NULL y el CASE se evalúa) la nación con una sección
// tardaba más de 60 s y acababa en 503; materializada, 0,47 s. El resultado es el mismo.
//
// LA RESPUESTA (`leerContornoEfectivo`): la colección dice su `cartografia` y su `tolerancia`, y la
// feature lleva `id` = la entidad canónica y `{clave, nombre, profundidad, efectiva, sin, con}`.
// LA TOLERANCIA es la de la CAPA en la que el cliente dibuja la unidad (`tolerancia=`, la que trae la
// colección de `/api/geom` de esa capa; fase 3, C11b): la misma con la que están dibujadas sus hijas y
// la misma unidad sin escenario, así que la línea casa. Hasta C11b era la del NIVEL DEL DATO de la
// ubicación (`tolerancia` de `core/tolerancias`; de una virtual, el de su profundidad declarada), que
// sigue siendo la de una petición sin `tolerancia=` (si ese nivel no tiene tolerancia propia, la del
// primero de debajo que la tiene, hasta el país: `nivelConTolerancia`, fase 4, D5a; dar nivel del dato
// a una profundidad que no lo tenía no cambia el contorno); pero la capa no la decide el nivel sino el
// ámbito en que se dibuja (`lib/core/resolucion.ts`): España con un escenario salía a 0,05 (la de los países
// del mundo) y la nación sin él a 0,01. Ni la de la capa ni la pedida (`simplify`) bajan del SUELO
// (`suelo`): 0,01 cuando el nivel del dato de la ubicación o de alguna pieza es uno que la cartografía
// declara para el mundo en el país o en su primer nivel (`geo.niveles_de` sin ámbito: los países, sus
// subregiones y su primer nivel), 0 en el resto; el mismo que tenía la forma de antes, leído del dato y
// no de una lista de niveles. La pedida por debajo del suelo es un 400; la de la capa se sube a él.
//
// LA CARTOGRAFÍA, si no se pide, es la de la ubicación (`geo.cartografia_de`; de una virtual, la de
// su primera pieza). Si alguna pieza no está en ella y la ubicación y todas las piezas sí están en la
// de esa pieza, se usa esa: es la de España, con cartografía propia, cuando gana o pierde una región
// de otro país (las piezas, del mapa del mundo; la ubicación, también en él).
//
// La forma de antes (`nivel=<nombre>&codigo=…`) se fue con el cliente que la pedía (fase 3, C10).
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { PROFUNDIDAD_PAIS, claveDeEntidad } from "@/lib/core/clave";
import { SIMPLIFY_MIN_MUNDO, tolerancia as toleranciaDeNivel } from "@/lib/core/tolerancias";
import {
  FRACCION_ASTILLA,
  FRACCION_MAX_ASTILLA,
  TOPE_ASTILLA_M2,
  esCodigoVirtual,
} from "@/lib/core/contornoEfectivo";
import { hayCanonica } from "./canonica";
import { fuentesDeNivel } from "./geometria";

type Fragmento = ReturnType<typeof sql>;

/** Una clave de la petición resuelta en la cartografía. */
interface FilaUnidad {
  /** Su posición en la lista pedida (desde 1). */
  i: number;
  /** La entidad de la clave (canónica desde la 171); `null` = no resuelve. */
  entidad: number | null;
  /** Su unidad en la cartografía. */
  propia: number | null;
  cartografia: string;
  con_fecha: boolean;
  /** Su profundidad declarada en la cartografía; `null` = no está en ella. */
  profundidad: number | null;
  /** El nombre de su unidad en la cartografía. */
  nombre: string | null;
  /** El nivel del dato de su profundidad (ver `nivelesDato`); `null` si no tiene. */
  nivel_dato: string | null;
  /**
   * Los candidatos a nivel del dato de su profundidad, en el orden de `nivelesDato` (el primero es
   * `nivel_dato`): de ellos sale la tolerancia por defecto (`nivelConTolerancia`). Vacío si no hay.
   */
  niveles_dato: string[];
  /** El de la profundidad declarada de una virtual (el mismo en todas las filas). */
  nivel_virtual: string | null;
  /** Los candidatos de la virtual, como `niveles_dato`. */
  niveles_virtual: string[];
  /** ¿Es `nivel_dato` uno que la cartografía declara para el mundo en el país o en su primer nivel? */
  mundo: boolean;
  /** Lo mismo con `nivel_virtual`. */
  mundo_virtual: boolean;
}

/** Unidades de una misma profundidad: sus entidades en la cartografía y las fuentes de su contorno. */
interface Grupo {
  ids: number[];
  fuentes: string[];
}

/**
 * Los candidatos a nivel del dato de una profundidad de la cartografía de `q` (una expresión SQL
 * `int`), en orden, con la regla de `./ambitoViejo`: por debajo del país, el de su país en esa
 * cartografía (`geo.nivel_local`) y, después, el de los niveles del mundo de la cartografía (la CTE
 * `w`, `geo.niveles_de` sin ámbito) en esa profundidad; en el país y por encima, los del mundo de su
 * profundidad y los de las de debajo hasta el país. El primero es su nivel del dato, del que sale el
 * SUELO de la tolerancia (`delMundo`); la tolerancia por defecto, del primero que la tiene
 * (`nivelConTolerancia`). Un `text[]`, vacío si no hay ninguno.
 */
const nivelesDato = (profundidad: Fragmento, pais: Fragmento) => sql`
  array_remove(ARRAY[
    (SELECT l.nivel_dato FROM geo.nivel_local l
      WHERE ${profundidad} > 0 AND l.ambito_id = ${pais} AND l.cartografia_id = q.cartografia
        AND l.profundidad_rel = ${profundidad})], NULL::text)
  || ARRAY(SELECT w.nivel_dato FROM w
            WHERE w.nivel_dato IS NOT NULL AND w.profundidad BETWEEN ${profundidad} AND greatest(${profundidad}, 0)
            ORDER BY w.profundidad)`;

/**
 * Las claves en la cartografía elegida o, sin ella, en la de la primera que resuelve. Una fila por
 * clave, en su orden; ninguna si la cartografía no existe. `profundidadVirtual`: la declarada de una
 * virtual, cuyo nivel del dato se busca en el país de su primera pieza.
 */
async function resolver(
  claves: readonly string[],
  elegida: string | null,
  profundidadVirtual: number | null = null,
): Promise<FilaUnidad[]> {
  const propia = (await hayCanonica())
    ? sql`geo.entidad_en_cartografia(t.entidad, c.id, NULL::date)`
    : sql`t.entidad`;
  return sql<FilaUnidad[]>`
    WITH t AS (
      SELECT x.i::int AS i, geo.ubicacion_de(x.clave) AS entidad
        FROM unnest(${claves as string[]}::text[]) WITH ORDINALITY AS x(clave, i)
    ), c AS (
      SELECT k.id, k.con_fecha
        FROM geo.cartografia k
       WHERE k.id = coalesce(${elegida}::text,
                             geo.cartografia_de((SELECT t.entidad FROM t WHERE t.entidad IS NOT NULL ORDER BY t.i LIMIT 1),
                                                NULL::text))
    ), w AS (
      SELECT n.profundidad, n.nivel_dato FROM c CROSS JOIN LATERAL geo.niveles_de(NULL::bigint, c.id, NULL::date) n
    ), p AS (
      SELECT t.i, t.entidad, ${propia} AS propia, c.id AS cartografia, c.con_fecha
        FROM t CROSS JOIN c
    ), q AS (
      SELECT p.*, u.profundidad::int AS profundidad, u.pais_id, e.nombre
        FROM p
        LEFT JOIN geo.ubicacion_nivel u
          ON u.cartografia_id = p.cartografia AND u.entidad_id = p.propia AND u.vigencia @> current_date
        LEFT JOIN geo.entidad e ON e.id = u.entidad_id
    ), n AS (
      SELECT q.i, q.entidad, q.propia, q.cartografia, q.con_fecha, q.profundidad, q.nombre,
             ${nivelesDato(sql`q.profundidad`, sql`q.pais_id`)} AS niveles_dato,
             ${nivelesDato(
               sql`${profundidadVirtual}::int`,
               sql`(SELECT x.pais_id FROM q x WHERE x.pais_id IS NOT NULL ORDER BY x.i LIMIT 1)`,
             )} AS niveles_virtual
        FROM q
    ), r AS (
      SELECT n.*, n.niveles_dato[1] AS nivel_dato, n.niveles_virtual[1] AS nivel_virtual
        FROM n
    )
    SELECT r.*,
           ${delMundo(sql`r.nivel_dato`)} AS mundo,
           ${delMundo(sql`r.nivel_virtual`)} AS mundo_virtual
      FROM r
     ORDER BY r.i`;
}

/**
 * ¿Es el nivel del dato `nivel` (una expresión SQL) uno de los que la cartografía de la petición
 * declara para el MUNDO (`w`, `geo.niveles_de` sin ámbito) en el país o en su primer nivel? Son los
 * del mapa mundial cuyo contorno no baja de `SIMPLIFY_MIN_MUNDO` (`suelo`): los países (y, por su
 * nivel del dato, sus subregiones) y su primer nivel. Sustituye a la lista de «niveles del mundo» de
 * `core/tolerancias` (API-59): lo dice el dato de cada cartografía.
 */
const delMundo = (nivel: Fragmento) => sql`
  EXISTS (SELECT 1 FROM w WHERE w.nivel_dato = ${nivel} AND w.profundidad <= ${PROFUNDIDAD_PAIS + 1}::int)`;

/**
 * El SUELO de la tolerancia de una petición: `SIMPLIFY_MIN_MUNDO` si la ubicación (o la profundidad
 * declarada de una virtual) o alguna pieza es de un nivel del mundo hasta el primero bajo el país
 * (`delMundo`), 0 si no. Es el de la forma de antes para los mismos niveles: una nación de su propia
 * cartografía (España en el IGN, la de `nivel=nacion`, sin suelo) es aquí un país, como en el resto.
 */
const suelo = (delMundoAlguna: readonly boolean[]): number => (delMundoAlguna.some(Boolean) ? SIMPLIFY_MIN_MUNDO : 0);

/**
 * La tolerancia del contorno: la pedida (`simplify`), que no baja del suelo; o, sin pedirla, la de la
 * CAPA en la que el cliente lo dibuja (`tolerancia`, la que trae la colección de `/api/geom` de esa
 * capa; fase 3, C11b), subida al suelo si baja de él; o, sin ninguna, la del nivel del dato de la
 * ubicación (`core/tolerancias`). `error` si la pedida baja del suelo o si no hay ninguna y la
 * ubicación no tiene nivel del dato con tolerancia.
 */
export function toleranciaDe(
  pedida: number | null,
  nivelUbicacion: string | null,
  minimo: number,
  deLaCapa: number | null = null,
): { ok: true; tolerancia: number } | { ok: false; minimo: number | null } {
  if (pedida !== null) return pedida < minimo ? { ok: false, minimo } : { ok: true, tolerancia: pedida };
  if (deLaCapa !== null) return { ok: true, tolerancia: Math.max(deLaCapa, minimo) };
  const defecto = nivelUbicacion === null ? null : toleranciaDeNivel(nivelUbicacion);
  return defecto === null ? { ok: false, minimo: null } : { ok: true, tolerancia: Math.max(defecto, minimo) };
}

/**
 * El nivel del dato del que sale la tolerancia por defecto de una ubicación: el primero de sus
 * candidatos (`nivelesDato`: el de su profundidad y, detrás, los de debajo hasta el país) que tiene
 * tolerancia propia (`core/tolerancias`). Un nivel del dato sin ella no cuenta, como si esa
 * profundidad no tuviera nivel del dato: dar nivel del dato a una profundidad que antes no lo tenía
 * (una fila nueva de `geo.nivel_local`) no le quita la tolerancia que tomaba del nivel de debajo.
 * `null` si ninguno la tiene.
 */
export function nivelConTolerancia(niveles: readonly string[]): string | null {
  return niveles.find((n) => toleranciaDeNivel(n) !== null) ?? null;
}

/** Las fuentes del contorno de cada profundidad en una cartografía (`fuentesDeNivel`), una vez por petición. */
type FuentesDe = (profundidad: number) => Promise<string[]>;

function fuentesEn(cartografia: string): FuentesDe {
  const leidas = new Map<number, Promise<string[]>>();
  return (profundidad) => {
    let f = leidas.get(profundidad);
    if (!f) leidas.set(profundidad, (f = fuentesDeNivel(cartografia, profundidad)));
    return f;
  };
}

/** Las unidades (en la cartografía) por profundidad, con las fuentes de su contorno. */
async function agrupar(unidades: readonly FilaUnidad[], fuentes: FuentesDe): Promise<Grupo[]> {
  const porProfundidad = new Map<number, number[]>();
  for (const u of unidades) {
    if (u.propia === null || u.profundidad === null) continue;
    const ids = porProfundidad.get(u.profundidad) ?? [];
    if (!ids.includes(u.propia)) ids.push(u.propia);
    porProfundidad.set(u.profundidad, ids);
  }
  return Promise.all([...porProfundidad].map(async ([profundidad, ids]) => ({ ids, fuentes: await fuentes(profundidad) })));
}

/** La base (el grupo de la ubicación; `null` sin ella) y los grupos de `sin` y de `con`. */
async function grupos(
  padre: FilaUnidad | null,
  sin: readonly FilaUnidad[],
  con: readonly FilaUnidad[],
  cartografia: string,
): Promise<[Grupo | null, Grupo[], Grupo[]]> {
  const fuentes = fuentesEn(cartografia);
  return Promise.all([
    padre ? agrupar([padre], fuentes).then((g) => g[0] ?? null) : Promise.resolve(null),
    agrupar(sin, fuentes),
    agrupar(con, fuentes),
  ]);
}

/** Fragmento SQL: geometría de PostGIS con el ajuste a rejilla y reparada. */
const geomAjustada = (g: Fragmento) => sql`ST_MakeValid(ST_SnapToGrid(${g}, 1e-6))`;

const VACIA = sql`ST_SetSRID('MULTIPOLYGON EMPTY'::geometry, 4326)`;

/**
 * SELECT de las geometrías (`g`) de un grupo: de cada entidad, sus fronteras vigentes en la primera
 * de las fuentes que tenga, con su geometría de trabajo (ver la cabecera).
 */
function contornos(g: Grupo): Fragmento {
  return sql`
    SELECT ${geomAjustada(sql`coalesce(f.geom_simple, f.geom)`)} AS g
      FROM (SELECT f.geom, f.geom_simple, rank() OVER (PARTITION BY f.entidad_id ORDER BY o.orden) AS r
              FROM unnest(${g.fuentes}::text[]) WITH ORDINALITY AS o(id, orden)
              JOIN geo.entidad_frontera f ON f.fuente_id = o.id
             WHERE f.entidad_id = ANY (${g.ids}::bigint[]) AND f.vigencia @> current_date
               AND GeometryType(f.geom) IN ('POLYGON', 'MULTIPOLYGON')) f
     WHERE f.r = 1`;
}

/** `UNION ALL` de los grupos; sin ninguno, un SELECT que no da filas. */
function unionDe(grupos: readonly Grupo[]): Fragmento {
  const trozos = grupos.map(contornos);
  if (trozos.length === 0) return sql`SELECT NULL::geometry AS g WHERE false`;
  return trozos.slice(1).reduce((acc, t) => sql`${acc} UNION ALL ${t}`, trozos[0]);
}

/**
 * La base: el contorno de la ubicación (una fila; ninguna si no lo tiene en la cartografía) o, sin
 * ubicación (una virtual), una fila sin geometría. Una sola frontera va tal cual; varias se unen.
 */
function baseDe(g: Grupo | null): Fragmento {
  if (g === null) return sql`SELECT NULL::geometry AS g`;
  // `ST_Union(geometry[])` es una función y no un agregado: el CASE no la calcula con una sola
  // frontera (la unión de una nación de 23.000 vértices consigo misma costaba 0,45 s).
  return sql`
    SELECT CASE WHEN cardinality(x.gs) = 1 THEN x.gs[1] ELSE ST_Union(x.gs) END AS g
      FROM (SELECT array_agg(c.g) AS gs FROM (${contornos(g)}) c) x
     WHERE x.gs IS NOT NULL`;
}

/**
 * El GeoJSON (6 decimales) del contorno efectivo, o `null` si no queda nada (o la ubicación no tiene
 * contorno). Ver la cabecera para el porqué de cada paso.
 */
async function calcular(base: Grupo | null, sin: readonly Grupo[], con: readonly Grupo[], tol: number): Promise<string | null> {
  const [row] = await sql<{ geojson: string }[]>`
    WITH
      base AS (${baseDe(base)}),
      sin AS (SELECT ST_Union(g) AS g FROM (${unionDe(sin)}) x),
      con AS (SELECT ST_Union(g) AS g FROM (${unionDe(con)}) x),
      -- 1. Base MÁS lo que gana (antes de restar: ver el orden en la cabecera).
      unido AS (
        SELECT ST_Union(COALESCE(base.g, ${VACIA}), COALESCE(con.g, ${VACIA})) AS g
          FROM base, con
      ),
      poli AS (
        SELECT d.geom AS p FROM unido, LATERAL ST_Dump(unido.g) d WHERE ST_Dimension(d.geom) = 2
      ),
      -- 2. Huecos que deja unir piezas de cartografías distintas: se rellenan los pegados a lo
      -- añadido que sean astillas; los demás (un enclave real) se conservan.
      relleno AS (
        SELECT ST_Collect(
                 CASE WHEN ST_NumInteriorRings(p) = 0 THEN p ELSE ST_MakePolygon(
                   ST_ExteriorRing(p),
                   ARRAY(
                     SELECT ST_ExteriorRing(h.geom) FROM ST_DumpRings(p) h
                      WHERE h.path[1] > 0
                        AND NOT (
                          COALESCE(ST_Intersects(h.geom, con.g), false)
                          AND (
                            ST_Area(h.geom::geography)
                              < LEAST(${FRACCION_ASTILLA}::float * ST_Area(p::geography), ${TOPE_ASTILLA_M2}::float)
                            OR ST_IsEmpty(ST_Buffer(h.geom, -${tol}::float))
                          )
                        )
                   )
                 ) END
               ) AS g
          FROM poli, con
      ),
      -- 3. Lo anterior MENOS lo que pierde; area_base da la escala de lo que es una astilla.
      -- MATERIALIZED: area_base se calcula una vez (ver la cabecera: sin ello, una vez por trozo).
      resta AS MATERIALIZED (
        SELECT ST_Difference(COALESCE(relleno.g, ${VACIA}), COALESCE(sin.g, ${VACIA})) AS g,
               COALESCE(ST_Area(relleno.g::geography), 0) AS area_base
          FROM relleno, sin
      ),
      -- 4. Restos de la resta, sin las astillas pegadas al corte (ver la cabecera).
      partes AS (
        SELECT d.geom AS p
          FROM resta, sin, LATERAL ST_Dump(resta.g) d
         WHERE ST_Dimension(d.geom) = 2
           AND NOT COALESCE(
             ST_Intersects(d.geom, sin.g)
             -- CASE: la erosión solo se calcula para restos pequeños, nunca sobre el cuerpo del padre.
             AND CASE
               WHEN ST_Area(d.geom::geography) >= ${FRACCION_MAX_ASTILLA}::float * resta.area_base THEN false
               ELSE ST_Area(d.geom::geography)
                      < LEAST(${FRACCION_ASTILLA}::float * resta.area_base, ${TOPE_ASTILLA_M2}::float)
                    OR ST_IsEmpty(ST_Buffer(d.geom, -${tol}::float))
             END,
             false)
      ),
      fin AS (
        SELECT ST_Multi(
                 ST_SimplifyPreserveTopology(
                   ST_CollectionExtract(ST_MakeValid(ST_Collect(partes.p)), 3), ${tol}::float)
               ) AS g
          FROM partes
      )
    SELECT ST_AsGeoJSON(fin.g, 6) AS geojson
      FROM fin, base
     WHERE fin.g IS NOT NULL AND NOT ST_IsEmpty(fin.g)`;
  return row?.geojson ?? null;
}

/** Una feature como texto: el id y las propiedades en JSON, la geometría tal como llega. */
const feature = (id: string | number, props: Record<string, unknown>, geojson: string) =>
  `{"type":"Feature","id":${JSON.stringify(id)},"properties":${JSON.stringify(props)},"geometry":${geojson}}`;

// ── La petición ──────────────────────────────────────────────────────────────

export interface PeticionContornoEfectivo {
  /** La clave de la ubicación (ya leída con `leerClave`) o una virtual (`VIR:<id>`). */
  ubicacion: string;
  /** Un id de `geo.cartografia`; `null` = la de la ubicación (ver la cabecera). */
  cartografia: string | null;
  /** La profundidad de una virtual, si se declara: sus piezas han de estar por debajo. */
  profundidad: number | null;
  /** Claves leídas, sin duplicados (`leerClaves`). */
  sin: readonly string[];
  con: readonly string[];
  /** Tolerancia de simplificación del RESULTADO, en grados (`simplify`); `null` = la de la capa o la del nivel. */
  tolerancia: number | null;
  /**
   * La de la capa en la que se dibuja (`tolerancia` de la ruta: la de su colección de `/api/geom`), para
   * que case con sus hijas y con la misma unidad sin cambiar; `null` (o ausente) = la del nivel del dato.
   * No baja del suelo: se sube a él.
   */
  toleranciaCapa?: number | null;
}

export type ResultadoContorno =
  | { ok: true; fc: string }
  | { ok: false; estado: 400 | 404; error: string; mensaje: string };

const fallo = (estado: 400 | 404, error: string, mensaje: string): ResultadoContorno => ({ ok: false, estado, error, mensaje });

/**
 * Las claves resueltas: en la cartografía pedida o, sin ella, en la de la ubicación; y si alguna pieza
 * no está en esa y todo está en la de esa pieza, en la de la pieza (ver la cabecera).
 */
async function resolverEnSuCartografia(
  claves: readonly string[],
  p: PeticionContornoEfectivo,
  virtual: boolean,
): Promise<FilaUnidad[]> {
  const filas = await resolver(claves, p.cartografia, virtual ? p.profundidad : null);
  if (p.cartografia !== null || virtual || filas.length === 0 || filas[0].profundidad === null) return filas;
  const fuera = filas.slice(1).find((u) => u.entidad !== null && u.profundidad === null);
  if (!fuera) return filas;
  const [suya] = await resolver([claves[fuera.i - 1]], null);
  if (!suya || suya.profundidad === null || suya.cartografia === filas[0].cartografia) return filas;
  const otras = await resolver(claves, suya.cartografia);
  return otras.length > 0 && otras.every((u) => u.profundidad !== null) ? otras : filas;
}

/** El contorno efectivo por clave y cartografía (ver la cabecera), o por qué no se sirve. */
export async function leerContornoEfectivo(p: PeticionContornoEfectivo): Promise<ResultadoContorno> {
  const virtual = esCodigoVirtual(p.ubicacion);
  if (virtual && p.sin.length > 0) {
    return fallo(400, "bad_request", "una unidad virtual no admite «sin»: no tiene geometría propia de la que restar");
  }
  if (!virtual && p.profundidad !== null) {
    return fallo(400, "bad_request", "nivel solo acompaña a una unidad virtual: la profundidad de una ubicación es la suya en la cartografía");
  }
  const cabecera = (c: string | null, t: number | null) =>
    `{"type":"FeatureCollection","cartografia":${JSON.stringify(c === null ? null : { id: c, conFecha: false })},` +
    `"tolerancia":${JSON.stringify(t)}`;
  // Una virtual sin nada que añadir no tiene contorno: no hay consulta (ni cartografía que decir).
  if (virtual && p.con.length === 0) return { ok: true, fc: `${cabecera(p.cartografia, p.tolerancia)},"features":[]}` };

  const claves = virtual ? [...p.con] : [p.ubicacion, ...p.sin, ...p.con];
  const filas = await resolverEnSuCartografia(claves, p, virtual);
  if (filas.length === 0) return fallo(400, "bad_request", `cartografía desconocida: ${p.cartografia}`);
  const { cartografia, con_fecha } = filas[0];
  if (con_fecha) {
    return fallo(400, "bad_request", `la cartografía ${cartografia} tiene fecha: sus lindes son de un año y un escenario no las reparte`);
  }
  const padre = virtual ? null : filas[0];
  if (padre && padre.entidad === null) return fallo(404, "not_found", `ubicación no encontrada: ${p.ubicacion}`);
  if (padre && padre.profundidad === null) {
    return fallo(400, "bad_request", `la ubicación ${p.ubicacion} no está en la cartografía ${cartografia}`);
  }
  const limite = padre ? padre.profundidad : p.profundidad;
  const piezas = virtual ? filas : filas.slice(1);
  for (const u of piezas) {
    const clave = claves[u.i - 1];
    if (u.entidad === null) return fallo(404, "not_found", `pieza no encontrada: ${clave}`);
    if (u.profundidad === null) return fallo(400, "bad_request", `la pieza ${clave} no está en la cartografía ${cartografia}`);
    if (limite !== null && u.profundidad <= limite) {
      return fallo(400, "bad_request", `la pieza ${clave} no está por debajo de ${p.ubicacion} en la cartografía ${cartografia}`);
    }
  }
  // La de una virtual, la de su profundidad declarada (sin declararla, ninguna: hay que pedirla).
  const nivelUbicacion = padre
    ? nivelConTolerancia(padre.niveles_dato)
    : p.profundidad === null
      ? null
      : nivelConTolerancia(filas[0].niveles_virtual);
  const mundoUbicacion = padre ? padre.mundo : p.profundidad !== null && filas[0].mundo_virtual;
  const minimo = suelo([mundoUbicacion, ...piezas.map((u) => u.mundo)]);
  const t = toleranciaDe(p.tolerancia, nivelUbicacion, minimo, p.toleranciaCapa ?? null);
  if (!t.ok) {
    return fallo(
      400,
      "bad_request",
      t.minimo === null
        ? `simplify: ${p.ubicacion} no tiene en la cartografía ${cartografia} un nivel del dato del que tomar la tolerancia; pídela`
        : `simplify mínimo para ${p.ubicacion} en la cartografía ${cartografia}: ${t.minimo}`,
    );
  }
  const nSin = virtual ? 0 : p.sin.length;
  const [base, sin, con] = await grupos(padre, piezas.slice(0, nSin), piezas.slice(nSin), cartografia);
  const geojson = await calcular(base, sin, con, t.tolerancia);
  const features: string[] = [];
  if (geojson !== null) {
    const id = padre ? (padre.entidad as number) : p.ubicacion;
    const props = {
      clave: padre ? claveDeEntidad(padre.entidad as number) : p.ubicacion,
      nombre: padre ? padre.nombre : null,
      profundidad: padre ? padre.profundidad : p.profundidad,
      efectiva: true,
      sin: p.sin.length,
      con: p.con.length,
    };
    features.push(feature(id, props, geojson));
  }
  return { ok: true, fc: `${cabecera(cartografia, t.tolerancia)},"features":[${features.join(",")}]}` };
}
