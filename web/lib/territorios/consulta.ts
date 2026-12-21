// ─────────────────────────────────────────────────────────────────────────────
// Lecturas de /admin/territorios sobre el modelo único (geo.entidad*): la ficha
// de gestión de una entidad, el árbol por cartografía, la búsqueda y el mapa de
// contexto (la entidad, su padre, sus hermanos y sus hijos).
//
// Lo que depende de la migración 132 (contrapartes en el modelo viejo, registro de
// cambios) se lee solo si existe: la ficha se puede consultar antes de migrar.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { DETALLE_NIVEL } from "@/lib/agentes/lista";
import type { Cartografia } from "@/lib/core/territorios";
import { conObjetoOpcional } from "@/lib/esquemaOpcional";

export interface EntidadGestion {
  id: number;
  nombre: string;
  tipo: string;
  vigencia: string;
  origen_modelo: string | null;
  codigo_legacy: string | null;
  detalle: string | null;
}

export interface CodigoEntidad {
  esquema: string;
  codigo: string;
  primario: boolean;
  vigencia: string;
}

export interface AristaEntidad {
  id: number;
  padre_id: number;
  padre_nombre: string;
  hijo_id: number;
  hijo_nombre: string;
  fuente_id: string;
  vigencia: string;
}

export interface HijosPorFuente {
  fuente_id: string;
  n: number;
}

export interface FronteraFila {
  id: number;
  fuente_id: string;
  vigencia: string;
  vigencia_cierta: string | null;
  certeza: string | null;
  origen_modelo: string | null;
  tipo_geom: string;
  n_puntos: number | null;
  area_km2: number | null;
}

export interface Contraparte {
  tabla: string;
  clave: string;
  fuente_id: string | null;
  /** Escaños (geo.provincia) o población (geo.municipio): lo único que solo vive ahí. */
  extra: number | null;
}

export interface CambioFila {
  id: number;
  en: string;
  operacion: string;
  params: Record<string, unknown>;
  avisos: number;
}

export interface FichaGestion {
  entidad: EntidadGestion;
  codigos: CodigoEntidad[];
  /** Aristas 'contiene' en las que es hija (sus padres, por fuente y vigencia). */
  padres: AristaEntidad[];
  /** Cuántos hijos vigentes en la fecha tiene en cada fuente. */
  hijos: HijosPorFuente[];
  fronteras: FronteraFila[];
  /** null = la migración 132 no está aplicada. */
  contrapartes: Contraparte[] | null;
  cambios: CambioFila[] | null;
}

async function existe(regclass: string): Promise<boolean> {
  const [r] = await sql<{ ok: boolean }[]>`SELECT to_regclass(${regclass}) IS NOT NULL AS ok`;
  return r.ok;
}

async function existeFuncion(firma: string): Promise<boolean> {
  const [r] = await sql<{ ok: boolean }[]>`SELECT to_regprocedure(${firma}) IS NOT NULL AS ok`;
  return r.ok;
}

/** ¿Está aplicada la migración 132? Las rutas de escritura lo necesitan. */
export function gestionDisponible(): Promise<boolean> {
  return existeFuncion("geo.gestion_mover(bigint,bigint,text[],date,boolean)");
}

export async function fichaGestion(id: number, fecha: string): Promise<FichaGestion | null> {
  const [entidad] = await sql<EntidadGestion[]>`
    SELECT e.id, e.nombre, e.tipo, e.vigencia::text AS vigencia, e.origen_modelo, e.codigo_legacy,
           ${DETALLE_NIVEL} AS detalle
      FROM geo.entidad e WHERE e.id = ${id}`;
  if (!entidad) return null;

  const [codigos, padres, hijos, fronteras] = await Promise.all([
    sql<CodigoEntidad[]>`
      SELECT esquema, codigo, primario, vigencia::text AS vigencia
        FROM geo.entidad_codigo WHERE entidad_id = ${id}
       ORDER BY primario DESC, esquema, lower(vigencia) NULLS FIRST`,
    sql<AristaEntidad[]>`
      SELECT j.id, j.padre_id, p.nombre AS padre_nombre, j.hijo_id, ${entidad.nombre}::text AS hijo_nombre,
             j.fuente_id, j.vigencia::text AS vigencia
        FROM geo.entidad_jerarquia j JOIN geo.entidad p ON p.id = j.padre_id
       WHERE j.hijo_id = ${id} AND j.tipo = 'contiene'
       ORDER BY j.fuente_id, upper_inf(j.vigencia) DESC, upper(j.vigencia) DESC`,
    sql<HijosPorFuente[]>`
      SELECT fuente_id, count(DISTINCT hijo_id)::int AS n
        FROM geo.entidad_jerarquia
       WHERE padre_id = ${id} AND tipo = 'contiene' AND vigencia @> ${fecha}::date
       GROUP BY fuente_id ORDER BY fuente_id`,
    sql<FronteraFila[]>`
      SELECT id, fuente_id, vigencia::text AS vigencia, vigencia_cierta::text AS vigencia_cierta, certeza,
             origen_modelo, GeometryType(geom) AS tipo_geom, n_puntos,
             round(area_km2::numeric, 3)::float8 AS area_km2
        FROM geo.entidad_frontera WHERE entidad_id = ${id}
       ORDER BY fuente_id, lower(vigencia) DESC NULLS LAST`,
  ]);

  let contrapartes: Contraparte[] | null = null;
  if (await existeFuncion("geo.gestion_contrapartes(bigint)")) {
    contrapartes = await sql<Contraparte[]>`
      SELECT c.tabla, c.clave, c.fuente_id,
             CASE c.tabla
               WHEN 'geo.provincia' THEN (SELECT escanos_congreso::int FROM geo.provincia WHERE id = c.clave::int)
               WHEN 'geo.municipio' THEN (SELECT poblacion FROM geo.municipio WHERE id = c.clave::int)
             END AS extra
        FROM geo.gestion_contrapartes(${id}) c
       ORDER BY c.tabla, c.fuente_id`;
  }
  let cambios: CambioFila[] | null = null;
  if (await existe("geo.entidad_cambio")) {
    cambios = await sql<CambioFila[]>`
      SELECT id, en::text AS en, operacion, params,
             COALESCE(jsonb_array_length(resultado->'avisos'), 0)::int AS avisos
        FROM geo.entidad_cambio WHERE entidad_id = ${id}
       ORDER BY id DESC LIMIT 15`;
  }
  return { entidad, codigos, padres, hijos, fronteras, contrapartes, cambios };
}

// ── Árbol y búsqueda ────────────────────────────────────────────────────────

export interface NodoArbol {
  id: number;
  nombre: string;
  tipo: string;
  vigencia: string;
  n_hijos: number;
}

const LIMITE_ARBOL = 500;

/**
 * Hijos vigentes de `padre` en una fuente, o las RAÍCES de la fuente (padres que no
 * son hijos de nadie en ella) si `padre` es null. Con el número de hijos de cada uno
 * para saber si se puede desplegar.
 */
export async function arbol(padre: number | null, fuente: string, fecha: string): Promise<{ nodos: NodoArbol[]; truncado: boolean }> {
  const filas =
    padre == null
      ? await sql<NodoArbol[]>`
          WITH vig AS (
            SELECT padre_id, hijo_id FROM geo.entidad_jerarquia
             WHERE fuente_id = ${fuente} AND tipo = 'contiene' AND vigencia @> ${fecha}::date
          ), raices AS (
            SELECT padre_id AS id, count(DISTINCT hijo_id)::int AS n_hijos FROM vig
             WHERE padre_id NOT IN (SELECT hijo_id FROM vig)
             GROUP BY padre_id
          )
          SELECT e.id, e.nombre, e.tipo, e.vigencia::text AS vigencia, r.n_hijos
            FROM raices r JOIN geo.entidad e ON e.id = r.id
           ORDER BY e.nombre LIMIT ${LIMITE_ARBOL + 1}`
      : await sql<NodoArbol[]>`
          SELECT e.id, e.nombre, e.tipo, e.vigencia::text AS vigencia,
                 (SELECT count(DISTINCT j2.hijo_id)::int FROM geo.entidad_jerarquia j2
                   WHERE j2.padre_id = e.id AND j2.fuente_id = ${fuente} AND j2.tipo = 'contiene'
                     AND j2.vigencia @> ${fecha}::date) AS n_hijos
            FROM (SELECT DISTINCT hijo_id FROM geo.entidad_jerarquia
                   WHERE padre_id = ${padre} AND fuente_id = ${fuente} AND tipo = 'contiene'
                     AND vigencia @> ${fecha}::date) j
            JOIN geo.entidad e ON e.id = j.hijo_id
           ORDER BY e.nombre LIMIT ${LIMITE_ARBOL + 1}`;
  return { nodos: filas.slice(0, LIMITE_ARBOL), truncado: filas.length > LIMITE_ARBOL };
}

export interface ResultadoBusquedaEntidad {
  id: number;
  nombre: string;
  tipo: string;
  vigencia: string;
  detalle: string | null;
}

/** Entidades (territorio/agrupación por defecto) por nombre plegado o código exacto. */
export async function buscarEntidades(q: string, limite: number, incluirAsentamientos = false): Promise<ResultadoBusquedaEntidad[]> {
  const t = q.trim();
  if (!t) return [];
  return sql<ResultadoBusquedaEntidad[]>`
    SELECT e.id, e.nombre, e.tipo, e.vigencia::text AS vigencia, ${DETALLE_NIVEL} AS detalle
      FROM geo.entidad e
     WHERE (geo.plegar(e.nombre) LIKE '%' || geo.plegar(${t}) || '%'
            OR EXISTS (SELECT 1 FROM geo.entidad_codigo k WHERE k.entidad_id = e.id AND lower(k.codigo) = lower(${t})))
       ${incluirAsentamientos ? sql`` : sql`AND e.tipo <> 'asentamiento'`}
     ORDER BY CASE WHEN geo.plegar(e.nombre) = geo.plegar(${t}) THEN 0
                   WHEN geo.plegar(e.nombre) LIKE geo.plegar(${t}) || '%' THEN 1 ELSE 2 END,
              upper_inf(e.vigencia) DESC, length(e.nombre), e.nombre
     LIMIT ${limite}`;
}

export interface FuenteJerarquia {
  fuente_id: string;
  aristas: number;
}

/** Cartografías con jerarquía y cuántas aristas vigentes tiene cada una. */
export function fuentesJerarquia(fecha: string): Promise<FuenteJerarquia[]> {
  return sql<FuenteJerarquia[]>`
    SELECT fuente_id, count(*)::int AS aristas
      FROM geo.entidad_jerarquia
     WHERE tipo = 'contiene' AND vigencia @> ${fecha}::date
     GROUP BY fuente_id ORDER BY count(*) DESC`;
}

/**
 * Fuentes de contornos poligonales (para copiar/derivar a otra): las que tienen al menos un
 * contorno, sin mirar de qué tabla vino. Una frontera es polígono o punto (CHECK
 * `frontera_tipo_geom`) y `n_puntos` es `ST_NPoints(geom)` (trigger de medidas): un polígono tiene
 * al menos 4, el mismo criterio que usa la 170 para llevarla a `geo.frontera_resolucion`. Recorre
 * las fuentes por el índice `ix_frontera_fuente` (que incluye `n_puntos`), sin leer geometrías.
 */
export function fuentesFrontera(): Promise<{ fuente_id: string }[]> {
  return sql<{ fuente_id: string }[]>`
    WITH RECURSIVE f AS (
      (SELECT fuente_id FROM geo.entidad_frontera ORDER BY fuente_id LIMIT 1)
      UNION ALL
      SELECT (SELECT fr.fuente_id FROM geo.entidad_frontera fr
               WHERE fr.fuente_id > f.fuente_id ORDER BY fr.fuente_id LIMIT 1)
        FROM f WHERE f.fuente_id IS NOT NULL
    )
    SELECT f.fuente_id FROM f
     WHERE f.fuente_id IS NOT NULL
       AND EXISTS (SELECT 1 FROM geo.entidad_frontera fr
                    WHERE fr.fuente_id = f.fuente_id AND fr.n_puntos >= 4)
     ORDER BY 1`;
}

/**
 * El catálogo de cartografías (`geo.cartografia` y sus fuentes, 167), en su orden. Es lo que la
 * gestión necesita para nombrar y ordenar las fuentes (`nombreFuente`, `ordenarFuentes`). En una
 * BD sin la 167, vacío: las fuentes salen por su id, en orden alfabético.
 */
export async function catalogoCartografias(): Promise<Cartografia[]> {
  const filas = await conObjetoOpcional(
    ["geo.cartografia", "geo.cartografia_fuente"],
    () => sql<Cartografia[]>`
      SELECT c.id, c.nombre, c.proveedor, c.licencia_fuente AS licencia, c.orden::int AS orden,
             c.con_fecha AS "conFecha", c.reserva_id AS "reservaId",
             COALESCE(array_agg(cf.fuente_id ORDER BY cf.profundidad_desde, cf.fuente_id)
                        FILTER (WHERE cf.fuente_id IS NOT NULL), '{}') AS fuentes
        FROM geo.cartografia c
        LEFT JOIN geo.cartografia_fuente cf ON cf.cartografia_id = c.id
       GROUP BY c.id
       ORDER BY c.orden, c.id`,
    [] as Cartografia[],
  );
  return [...filas];
}

// ── Mapa de contexto ────────────────────────────────────────────────────────

const LIMITE_FEATURES = 3000;

/**
 * FeatureCollection para el mapa de gestión: la entidad (`rol: sel`), su padre en la
 * fuente (`padre`), sus hermanos (`hermano`) y sus hijos (`hijo`), con el contorno
 * vigente en la fecha y en la misma fuente. La entidad sin contorno en esa fuente usa
 * el de cualquier otra (`otra_fuente: true`). Simplifica según el tamaño del encuadre.
 */
export async function mapaEntidad(id: number, fuente: string, fecha: string): Promise<string> {
  const [r] = await sql<{ fc: string }[]>`
    WITH padre AS (
      SELECT padre_id AS id FROM geo.entidad_jerarquia
       WHERE hijo_id = ${id} AND fuente_id = ${fuente} AND tipo = 'contiene' AND vigencia @> ${fecha}::date
       ORDER BY padre_id LIMIT 1
    ), miembros AS (
      SELECT ${id}::bigint AS id, 'sel' AS rol
      UNION ALL SELECT id, 'padre' FROM padre
      UNION ALL
      SELECT DISTINCT j.hijo_id, 'hermano' FROM geo.entidad_jerarquia j, padre
       WHERE j.padre_id = padre.id AND j.fuente_id = ${fuente} AND j.tipo = 'contiene'
         AND j.vigencia @> ${fecha}::date AND j.hijo_id <> ${id}
      UNION ALL
      SELECT DISTINCT j.hijo_id, 'hijo' FROM geo.entidad_jerarquia j
       WHERE j.padre_id = ${id} AND j.fuente_id = ${fuente} AND j.tipo = 'contiene'
         AND j.vigencia @> ${fecha}::date
    ), formas AS (
      SELECT m.id, m.rol, e.nombre, f.geom, f.geom_simple, f.otra
        FROM miembros m
        JOIN geo.entidad e ON e.id = m.id
        CROSS JOIN LATERAL (
          SELECT fr.geom, fr.geom_simple, fr.fuente_id <> ${fuente} AS otra
            FROM geo.entidad_frontera fr
           WHERE fr.entidad_id = m.id AND fr.vigencia @> ${fecha}::date
             AND GeometryType(fr.geom) = 'MULTIPOLYGON'
             AND (fr.fuente_id = ${fuente} OR m.rol = 'sel')
           ORDER BY fr.fuente_id = ${fuente} DESC, lower(fr.vigencia) DESC NULLS LAST
           LIMIT 1) f
       LIMIT ${LIMITE_FEATURES}
    ), caja AS (
      SELECT ST_Extent(geom) AS b FROM formas WHERE rol IN ('sel', 'padre', 'hijo')
    ), tol AS (
      SELECT GREATEST(0.0002, LEAST(0.05, (ST_XMax(b) - ST_XMin(b)) / 1500.0)) AS t FROM caja
    )
    SELECT json_build_object(
             'type', 'FeatureCollection',
             'features', COALESCE(json_agg(json_build_object(
               'type', 'Feature',
               'id', f.id,
               'properties', json_build_object('id', f.id, 'nombre', f.nombre, 'rol', f.rol, 'otra_fuente', f.otra),
               'geometry', ST_AsGeoJSON(
                  CASE WHEN f.geom_simple IS NOT NULL AND tol.t >= 0.01 THEN f.geom_simple
                       ELSE ST_SimplifyPreserveTopology(f.geom, tol.t) END, 5)::json
             ) ORDER BY CASE f.rol WHEN 'padre' THEN 0 WHEN 'hermano' THEN 1 WHEN 'sel' THEN 2 ELSE 3 END), '[]'::json)
           )::text AS fc
      FROM formas f CROSS JOIN tol`;
  return r.fc;
}

/** Un contorno concreto como GeoJSON (descarga), sin simplificar. */
export async function fronteraGeojson(id: number): Promise<string | null> {
  const [r] = await sql<{ fc: string }[]>`
    SELECT json_build_object(
             'type', 'Feature',
             'properties', json_build_object('frontera_id', f.id, 'entidad_id', f.entidad_id, 'nombre', e.nombre,
                                             'fuente', f.fuente_id, 'vigencia', f.vigencia::text),
             'geometry', ST_AsGeoJSON(f.geom, 6)::json)::text AS fc
      FROM geo.entidad_frontera f JOIN geo.entidad e ON e.id = f.entidad_id
     WHERE f.id = ${id}`;
  return r?.fc ?? null;
}

/** Versión del modelo para invalidar las geometrías cacheadas del mapa principal. */
export async function versionGeo(): Promise<number> {
  if (!(await existe("geo.entidad_cambio"))) return 0;
  const [r] = await sql<{ v: number }[]>`SELECT COALESCE(max(id), 0)::bigint AS v FROM geo.entidad_cambio`;
  return r.v;
}
