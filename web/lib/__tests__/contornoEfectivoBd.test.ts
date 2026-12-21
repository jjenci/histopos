// @vitest-environment node
//
// El contorno efectivo por entidad y cartografía (`lib/territorios/contornoEfectivo.ts`, fase 3, S10;
// desde C10, la única forma) contra la consulta por tablas de nivel de antes, COPIADA aquí tal como
// estaba en `lib/queries.ts` (main 9ca6341: `baseEfectiva`, `piezasEfectivas`, `getGeomEfectiva`), sobre
// la misma BD. OPT-IN: `DATABASE_URL_GEOMETRIA_TEST=postgres://…` (sin ella, se salta). Solo lee; con el
// rol de la web (`app_web`) basta. La ruta dobla el cálculo (`geomEfectivaRoute.test.ts`) y su lógica
// se prueba con la BD doblada (`contornoEfectivoCalculo.test.ts`): esto es lo único que mira su SQL.
//
//   docker run --rm --user 1001:1001 --network datamaps_net -e HOME=/tmp \
//     --env-file <repo>/.env --env-file <repo>/.env.web-prod \
//     -v <checkout>:/repo -w /repo/web node:22-alpine \
//     sh -c 'DATABASE_URL_GEOMETRIA_TEST="$DATABASE_URL" node_modules/.bin/vitest run lib/__tests__/contornoEfectivoBd.test.ts'
//
// Fija, con los datos de la BD del PC (2026-11-14, BD en la 173; desde el 2026-11-17, en la 174, sin la
// comunidad 20; C10, 2026-11-21):
//   - la forma general, con cada pregunta de antes traducida a claves (la misma traducción que hacía
//     el adaptador de la forma de antes hasta C10: `nivel:CÓDIGO`, la división por su id, la subregión
//     por su M49), da la MISMA geometría que la consulta vieja en España (comunidades, provincias,
//     municipios, la nación, virtuales, cadenas de con y sin, secciones) y en el mundo (países de CGAZ
//     y de Natural Earth, subregiones, divisiones de CGAZ y de gbOpen, un estado de EE. UU.,
//     virtuales); lo que no existe, que la vieja daba vacío, es un 404;
//   - sin tolerancia pedida (como la pide el cliente desde C10), la del nivel del dato de la ubicación
//     es la que mandaba el cliente para ese nivel: el mismo contorno; España, la de un país (0,05);
//   - el suelo de la tolerancia pedida es el de la vieja para las mismas unidades, leído del dato;
//   - España con una región de Francia y sin cartografía pedida: la de la región (CGAZ), la misma
//     geometría que la vieja con `fuente=geoboundaries_cgaz`;
//   - la nación con una sección (lo que daba el 503 en prod) responde en segundos;
//   - la geometría de trabajo de `geo.entidad_frontera` (`geom_simple` o la cruda) es la que leía la
//     vieja de sus tablas: la cruda de `geo.*` y la materializada de `world.*`;
//   - de una unidad con frontera en dos fuentes de la lista de su profundidad, gana la primera.

import { afterAll, describe, expect, it, vi } from "vitest";

const urlBd = process.env.DATABASE_URL_GEOMETRIA_TEST;

vi.mock("@/lib/db", async (importOriginal) => {
  if (process.env.DATABASE_URL_GEOMETRIA_TEST) process.env.DATABASE_URL = process.env.DATABASE_URL_GEOMETRIA_TEST;
  return importOriginal();
});

// Las fuentes de una profundidad, dobladas solo en la prueba de la prioridad: hoy ninguna unidad tiene
// frontera vigente en dos fuentes de la lista de su cartografía (medido en la BD del PC el 2026-11-14).
const orden = vi.hoisted(() => ({ fuentes: null as string[] | null }));
vi.mock("@/lib/territorios/geometria", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/territorios/geometria")>();
  return {
    ...real,
    fuentesDeNivel: (c: string, p: number) => (orden.fuentes ? Promise.resolve(orden.fuentes) : real.fuentesDeNivel(c, p)),
  };
});

import { sql } from "@/lib/db";
import {
  FRACCION_ASTILLA,
  FRACCION_MAX_ASTILLA,
  TOPE_ASTILLA_M2,
  esCodigoVirtual,
} from "@/lib/core/contornoEfectivo";
import { profundidadAdm } from "@/lib/core/divisionVieja";
import { leerContornoEfectivo, type PeticionContornoEfectivo } from "@/lib/territorios/contornoEfectivo";

interface Pieza {
  nivel: string;
  codigo: string;
}

/** Agrupa las piezas por nivel (lo que consume la SQL vieja: un `UNION ALL` por nivel). */
function porNivel(piezas: readonly Pieza[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const p of piezas) {
    const lista = out.get(p.nivel);
    if (lista) lista.push(p.codigo);
    else out.set(p.nivel, [p.codigo]);
  }
  return out;
}

// ── La consulta vieja, copiada de lib/queries.ts (main 9ca6341) ──────────────

const geomAjustada = (g: ReturnType<typeof sql>) => sql`ST_MakeValid(ST_SnapToGrid(${g}, 1e-6))`;

const VACIA = sql`ST_SetSRID('MULTIPOLYGON EMPTY'::geometry, 4326)`;

const idDeDivisionNum = (codigo: string) => Number(codigo.replace(/^ADM:/, ""));

/** SELECT de una fila `(g, nombre)` con la geometría base del padre, o `NULL` si es virtual. */
function baseEfectiva(nivel: string, codigo: string, fuente: string | null) {
  if (esCodigoVirtual(codigo)) return sql`SELECT NULL::geometry AS g, NULL::text AS nombre`;
  switch (nivel) {
    case "nacion":
      return sql`
        SELECT ${geomAjustada(sql`n.geom`)} AS g, n.nombre
          FROM geo.nacion n
         WHERE n.deleted_at IS NULL AND n.geom IS NOT NULL AND n.codigo_iso = ${codigo.toUpperCase()}::bpchar`;
    case "ccaa":
      return sql`
        SELECT ${geomAjustada(sql`ca.geom`)} AS g, ca.nombre
          FROM geo.comunidad_autonoma ca
         WHERE ca.deleted_at IS NULL AND ca.geom IS NOT NULL AND trim(ca.codigo) = ${codigo}`;
    case "provincia":
      return sql`
        SELECT ${geomAjustada(sql`p.geom`)} AS g, p.nombre
          FROM geo.provincia p
         WHERE p.deleted_at IS NULL AND p.geom IS NOT NULL AND p.codigo_ine = ${codigo}::bpchar`;
    case "municipio":
      return sql`
        SELECT ${geomAjustada(sql`m.geom`)} AS g, m.nombre
          FROM geo.municipio m
         WHERE m.deleted_at IS NULL AND m.geom IS NOT NULL AND m.codigo_ine = ${codigo}::bpchar`;
    case "pais":
      return sql`
        SELECT ${geomAjustada(sql`cb.geom_simple`)} AS g, COALESCE(c.name_es, c.name_en) AS nombre
          FROM world.country c
          JOIN world.country_boundary cb ON cb.country_id = c.id
         WHERE cb.source_id = ${fuente}::text AND cb.geom_simple IS NOT NULL
           AND c.iso_a3 = ${codigo.toUpperCase()}::bpchar`;
    case "subregion":
      return sql`
        SELECT ${geomAjustada(sql`sb.geom_simple`)} AS g, s.name_es AS nombre
          FROM world.subregion_boundary sb
          JOIN world.subregion s ON s.code = sb.subregion_code
         WHERE sb.source_id = ${fuente}::text AND sb.subregion_code = ${codigo}::bpchar`;
    default: {
      // adm1…adm5: la división por su id (`ADM:<id>`), con la geometría materializada.
      return sql`
        SELECT ${geomAjustada(sql`COALESCE(a.geom_simplificada, a.geom)`)} AS g, a.name AS nombre
          FROM world.admin_area a
         WHERE a.id = ${idDeDivisionNum(codigo)}::bigint AND a.level = ${profundidadAdm(nivel) ?? 0}`;
    }
  }
}

/** SELECT de las geometrías (`g`) de las piezas de UN nivel, por sus códigos. */
function piezasEfectivas(nivel: string, codigos: string[], fuente: string | null) {
  // `text[]` → `bpchar[]`: los códigos de `geo.*` son `char(n)` y comparar con `bpchar`
  // deja usar el índice único de cada tabla (con `trim()` haría un barrido).
  const cods = sql`${codigos}::text[]::bpchar[]`;
  switch (nivel) {
    case "ccaa":
      return sql`
        SELECT ${geomAjustada(sql`ca.geom`)} AS g FROM geo.comunidad_autonoma ca
         WHERE ca.deleted_at IS NULL AND ca.geom IS NOT NULL AND ca.codigo = ANY(${cods})`;
    case "provincia":
      return sql`
        SELECT ${geomAjustada(sql`p.geom`)} AS g FROM geo.provincia p
         WHERE p.deleted_at IS NULL AND p.geom IS NOT NULL AND p.codigo_ine = ANY(${cods})`;
    case "municipio":
      return sql`
        SELECT ${geomAjustada(sql`m.geom`)} AS g FROM geo.municipio m
         WHERE m.deleted_at IS NULL AND m.geom IS NOT NULL AND m.codigo_ine = ANY(${cods})`;
    case "seccion":
      return sql`
        SELECT ${geomAjustada(sql`s.geom`)} AS g FROM geo.seccion_censal s
         WHERE s.deleted_at IS NULL AND s.geom IS NOT NULL AND s.codigo_ine = ANY(${cods})`;
    case "pais":
      return sql`
        SELECT ${geomAjustada(sql`cb.geom_simple`)} AS g
          FROM world.country c
          JOIN world.country_boundary cb ON cb.country_id = c.id
         WHERE cb.source_id = ${fuente}::text AND cb.geom_simple IS NOT NULL
           AND c.iso_a3 = ANY(${codigos.map((c) => c.toUpperCase())}::text[]::bpchar[])`;
    default: {
      // adm1…adm5 por id: una división pertenece a una sola fuente, no hace falta filtrarla.
      const ids = codigos.map(idDeDivisionNum);
      return sql`
        SELECT ${geomAjustada(sql`COALESCE(a.geom_simplificada, a.geom)`)} AS g
          FROM world.admin_area a
         WHERE a.id = ANY(${ids}::bigint[]) AND a.level = ${profundidadAdm(nivel) ?? 0}`;
    }
  }
}

/** `UNION ALL` de las piezas de todos los niveles; sin piezas, un SELECT que no da filas. */
function unionDePiezas(piezas: readonly Pieza[], fuente: string | null) {
  const trozos = [...porNivel(piezas)].map(([nivel, codigos]) => piezasEfectivas(nivel, codigos, fuente));
  if (trozos.length === 0) return sql`SELECT NULL::geometry AS g WHERE false`;
  return trozos.slice(1).reduce((acc, t) => sql`${acc} UNION ALL ${t}`, trozos[0]);
}

interface GeomEfectivaArgs {
  nivel: string;
  codigo: string;
  sin: readonly Pieza[];
  con: readonly Pieza[];
  /** Tolerancia de simplificación del RESULTADO, en grados. */
  tolerancia: number;
  /** `world.source.source_id` ya resuelto; `null` en los niveles de `geo.*`. */
  fuente: string | null;
}

const FC_VACIA_VIEJA = '{"type":"FeatureCollection","features":[]}';

/**
 * Contorno efectivo de un padre como `FeatureCollection` de UNA feature (o ninguna si no
 * queda nada, o si el padre real no existe). Ver el bloque de arriba para el porqué.
 */
async function efectivaVieja(args: GeomEfectivaArgs): Promise<string> {
  const { nivel, codigo, sin, con, tolerancia: tol, fuente } = args;
  // Una virtual sin nada que añadir no tiene contorno: sin base ni `con` no hay consulta.
  if (esCodigoVirtual(codigo) && con.length === 0) return FC_VACIA_VIEJA;
  const [row] = await sql<[{ fc: string }]>`
    WITH
      base AS (${baseEfectiva(nivel, codigo, fuente)}),
      sin AS (SELECT ST_Union(g) AS g FROM (${unionDePiezas(sin, fuente)}) x),
      con AS (SELECT ST_Union(g) AS g FROM (${unionDePiezas(con, fuente)}) x),
      -- 1. Base MÁS lo que gana (antes de restar: ver el orden en el bloque de arriba).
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
      resta AS (
        SELECT ST_Difference(COALESCE(relleno.g, ${VACIA}), COALESCE(sin.g, ${VACIA})) AS g,
               COALESCE(ST_Area(relleno.g::geography), 0) AS area_base
          FROM relleno, sin
      ),
      -- 4. Restos de la resta, sin las astillas pegadas al corte (ver el bloque de arriba).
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
    SELECT json_build_object(
      'type', 'FeatureCollection',
      'features', COALESCE((
        SELECT json_agg(json_build_object(
          'type', 'Feature',
          'id', ${codigo}::text,
          'properties', json_build_object(
            'clave', ${codigo}::text,
            'nombre', base.nombre,
            'efectiva', true,
            'sin', ${sin.length}::int,
            'con', ${con.length}::int
          ),
          'geometry', ST_AsGeoJSON(fin.g, 6)::json
        ))
        FROM fin, base
        WHERE fin.g IS NOT NULL AND NOT ST_IsEmpty(fin.g)
      ), '[]'::json)
    )::text AS fc
  `;
  return row.fc;
}

// ── Los casos ────────────────────────────────────────────────────────────────

const CGAZ = "geoboundaries_cgaz";
const NE = "natural_earth";

interface Caso {
  nivel: string;
  codigo: string;
  sin?: string;
  con?: string;
  tolerancia: number;
  /** La fuente del mundo (`null` en España). */
  fuente?: string;
}

const piezas = (texto?: string): Pieza[] =>
  (texto ? texto.split(",") : []).map((x) => {
    const i = x.indexOf(":");
    return { nivel: x.slice(0, i), codigo: x.slice(i + 1) };
  });

/** Los municipios de una provincia, como piezas `municipio:<INE>` (los `n` primeros). */
async function municipios(provincia: string, n: number): Promise<string> {
  const filas = await sql<{ c: string }[]>`
    SELECT m.codigo_ine AS c FROM geo.municipio m
     WHERE m.codigo_ine LIKE ${`${provincia}%`} AND m.deleted_at IS NULL
     ORDER BY m.codigo_ine LIMIT ${n}`;
  return filas.map((f) => `municipio:${f.c.trim()}`).join(",");
}

const ESPANA: Caso[] = [
  { nivel: "ccaa", codigo: "07", sin: "provincia:09", tolerancia: 0.01 },
  { nivel: "ccaa", codigo: "17", con: "provincia:09", tolerancia: 0.01 },
  { nivel: "ccaa", codigo: "17", con: "provincia:09", sin: "municipio:09109", tolerancia: 0.01 },
  { nivel: "ccaa", codigo: "16", con: "municipio:09109", tolerancia: 0.01 },
  { nivel: "ccaa", codigo: "07", sin: "provincia:09,provincia:24", con: "municipio:01059", tolerancia: 0.01 },
  // La base sola de una comunidad diminuta y de una de muchas piezas: lo que fijaba la 20 («Territorios no
  // asociados», 10 islotes y 7 km²), que la migración 174 sacó de `geo.ubicacion_nivel` de `ign_es`
  // (2026-11-17): Ceuta y Melilla (una pieza, 12 y 13 km², casi nada a 0,01) y Baleares (446 piezas).
  { nivel: "ccaa", codigo: "18", tolerancia: 0.01 },
  { nivel: "ccaa", codigo: "19", tolerancia: 0.01 },
  { nivel: "ccaa", codigo: "04", tolerancia: 0.01 },
  { nivel: "provincia", codigo: "09", sin: "municipio:09109", tolerancia: 0.005 },
  { nivel: "provincia", codigo: "01", con: "municipio:09109", tolerancia: 0.005 },
  { nivel: "provincia", codigo: "09", sin: "seccion:0905901001,seccion:0905901002", tolerancia: 0.005 },
  { nivel: "municipio", codigo: "09059", sin: "seccion:0905901001", tolerancia: 0.0008 },
  { nivel: "municipio", codigo: "09059", con: "seccion:4217301001", tolerancia: 0.0008 },
  { nivel: "nacion", codigo: "ES", sin: "ccaa:09", tolerancia: 0.02 },
  { nivel: "ccaa", codigo: "VIR:leon", con: "provincia:24", tolerancia: 0.01 },
  { nivel: "ccaa", codigo: "VIR:fusion", con: "provincia:09,provincia:26,provincia:42", tolerancia: 0.01 },
];
/**
 * Lo que no existe: la vieja no encontraba la fila (un padre, colección vacía; una pieza, no restaba
 * nada); la general, 404.
 */
const NO_EXISTE: Caso[] = [
  { nivel: "ccaa", codigo: "99", sin: "provincia:09", tolerancia: 0.01 },
  { nivel: "provincia", codigo: "09", sin: "municipio:99999", tolerancia: 0.005 },
  { nivel: "pais", codigo: "XXX", sin: "adm1:ADM:505", tolerancia: 0.05, fuente: CGAZ },
  { nivel: "subregion", codigo: "999", sin: "pais:ESP", tolerancia: 0.05, fuente: CGAZ },
];

const MUNDO: Caso[] = [
  { nivel: "pais", codigo: "FRA", sin: "adm1:ADM:505", tolerancia: 0.05, fuente: CGAZ },
  { nivel: "pais", codigo: "FRA", sin: "adm1:ADM:5155,adm1:ADM:5161", tolerancia: 0.05, fuente: NE },
  { nivel: "pais", codigo: "ESP", sin: "adm1:ADM:2490", tolerancia: 0.05, fuente: CGAZ },
  { nivel: "pais", codigo: "ESP", tolerancia: 0.05, fuente: NE },
  { nivel: "subregion", codigo: "039", sin: "pais:PRT", tolerancia: 0.05, fuente: CGAZ },
  { nivel: "subregion", codigo: "155", con: "pais:ESP", tolerancia: 0.05, fuente: NE },
  { nivel: "adm1", codigo: "ADM:505", sin: "adm2:ADM:27602", tolerancia: 0.01, fuente: CGAZ },
  // Un estado de EE. UU.: la clave da la entidad de Natural Earth y la geometría es la de CGAZ.
  { nivel: "adm1", codigo: "ADM:139", sin: "adm2:ADM:56261,adm2:ADM:56829", tolerancia: 0.01, fuente: CGAZ },
  // gbOpen bajo CGAZ.
  { nivel: "adm2", codigo: "ADM:27600", sin: "adm3:ADM:104838", tolerancia: 0.005, fuente: CGAZ },
  { nivel: "adm2", codigo: "ADM:27099", tolerancia: 0.005, fuente: CGAZ },
  { nivel: "subregion", codigo: "VIR:s", con: "pais:ESP,pais:PRT", tolerancia: 0.05, fuente: CGAZ },
  { nivel: "pais", codigo: "VIR:p", con: "adm1:ADM:505,adm1:ADM:502", tolerancia: 0.05, fuente: CGAZ },
  // Una división por su nivel (ADM:105126, Antony, es de nivel 3). La forma general no tiene nombres de
  // nivel: lo que la vieja hacía con la misma división pedida como de otro nivel (no encontrarla) ya no
  // se puede preguntar.
  { nivel: "pais", codigo: "FRA", sin: "adm3:ADM:105126", tolerancia: 0.05, fuente: CGAZ },
];

/**
 * La clave de lo que nombraba la forma de antes, con la traducción de su adaptador (S10-C10): la
 * virtual tal cual, la subregión por su M49, la división por su id (`ADM:493` → `adm1:493`) y el resto
 * como `nivel:CÓDIGO`.
 */
function clave(nivel: string, codigo: string): string {
  if (esCodigoVirtual(codigo)) return codigo;
  if (nivel === "subregion") return `un_m49:${codigo}`;
  return `${nivel}:${codigo.replace(/^ADM:/, "").toUpperCase()}`;
}

/** La pregunta de antes por la forma general (la cartografía de España, la de la ubicación). */
const peticion = (c: Caso, tolerancia: number | null = c.tolerancia, profundidad: number | null = null): PeticionContornoEfectivo => ({
  ubicacion: clave(c.nivel, c.codigo),
  cartografia: c.fuente ?? null,
  profundidad,
  sin: piezas(c.sin).map((p) => clave(p.nivel, p.codigo)),
  con: piezas(c.con).map((p) => clave(p.nivel, p.codigo)),
  tolerancia,
});

type Coleccion = { features: { geometry: unknown }[]; tolerancia?: number };

/** Una petición de la forma general con lo que no se diga por defecto (`sueloGeneral`). */
type General = Pick<PeticionContornoEfectivo, "ubicacion" | "tolerancia"> & Partial<PeticionContornoEfectivo>;

const vieja = async (c: Caso): Promise<Coleccion> =>
  JSON.parse(
    await efectivaVieja({ nivel: c.nivel, codigo: c.codigo, sin: piezas(c.sin), con: piezas(c.con), tolerancia: c.tolerancia, fuente: c.fuente ?? null }),
  );

async function general(p: PeticionContornoEfectivo): Promise<Coleccion> {
  const r = await leerContornoEfectivo(p);
  if (!r.ok) throw new Error(r.mensaje);
  return JSON.parse(r.fc);
}

const nombre = (c: Caso) => `${c.nivel}:${c.codigo}${c.sin ? ` sin ${c.sin}` : ""}${c.con ? ` con ${c.con}` : ""}${c.fuente ? ` (${c.fuente})` : ""}`;

/** La geometría de las dos: la de la consulta vieja y la de la general con la misma pregunta. */
async function ambas(c: Caso): Promise<[unknown, unknown]> {
  const [v, n] = await Promise.all([vieja(c), general(peticion(c))]);
  expect(v.features).toHaveLength(1);
  expect(n.features).toHaveLength(1);
  return [v.features[0].geometry, n.features[0].geometry];
}

/**
 * Sin tolerancia pedida (el cliente desde C10): la del nivel del dato de la ubicación, la que el
 * cliente mandaba para su nivel (`c.tolerancia`). `profundidad`, la declarada de una virtual.
 */
const POR_DEFECTO: [Caso, number | null][] = [
  [{ nivel: "ccaa", codigo: "07", sin: "provincia:09", tolerancia: 0.01 }, null],
  [{ nivel: "ccaa", codigo: "17", con: "provincia:09", tolerancia: 0.01 }, null],
  [{ nivel: "ccaa", codigo: "16", con: "municipio:09109", tolerancia: 0.01 }, null],
  [{ nivel: "provincia", codigo: "09", sin: "municipio:09109", tolerancia: 0.005 }, null],
  [{ nivel: "provincia", codigo: "01", con: "municipio:09109", tolerancia: 0.005 }, null],
  [{ nivel: "municipio", codigo: "09059", sin: "seccion:0905901001", tolerancia: 0.0008 }, null],
  [{ nivel: "municipio", codigo: "09001", con: "seccion:0905901001", tolerancia: 0.0008 }, null],
  [{ nivel: "ccaa", codigo: "VIR:leon", con: "provincia:24", tolerancia: 0.01 }, 1],
  [{ nivel: "provincia", codigo: "VIR:enclave", con: "municipio:09109", tolerancia: 0.005 }, 2],
  [{ nivel: "pais", codigo: "FRA", sin: "adm1:ADM:505", tolerancia: 0.05, fuente: CGAZ }, null],
  [{ nivel: "pais", codigo: "FRA", sin: "adm1:ADM:5155,adm1:ADM:5161", tolerancia: 0.05, fuente: NE }, null],
  [{ nivel: "subregion", codigo: "039", sin: "pais:PRT", tolerancia: 0.05, fuente: CGAZ }, null],
  [{ nivel: "subregion", codigo: "155", con: "pais:ESP", tolerancia: 0.05, fuente: NE }, null],
  [{ nivel: "adm1", codigo: "ADM:505", sin: "adm2:ADM:27602", tolerancia: 0.01, fuente: CGAZ }, null],
  [{ nivel: "adm2", codigo: "ADM:27600", sin: "adm3:ADM:104838", tolerancia: 0.005, fuente: CGAZ }, null],
  [{ nivel: "pais", codigo: "VIR:p", con: "adm1:ADM:505,adm1:ADM:502", tolerancia: 0.05, fuente: CGAZ }, 0],
  [{ nivel: "subregion", codigo: "VIR:s", con: "pais:ESP,pais:PRT", tolerancia: 0.05, fuente: CGAZ }, -1],
];

describe.skipIf(!urlBd)("contorno efectivo por entidad y cartografía · contra la consulta vieja · BD real", { timeout: 300_000 }, () => {
  afterAll(async () => {
    await sql.end();
  });

  it.each(ESPANA.map((c) => [nombre(c), c] as const))("España: la general da la geometría de la consulta vieja: %s", async (_n, c) => {
    const [v, n] = await ambas(c);
    expect(n).toEqual(v);
  });

  it.each(MUNDO.map((c) => [nombre(c), c] as const))("el mundo: la general da la geometría de la consulta vieja: %s", async (_n, c) => {
    const [v, n] = await ambas(c);
    expect(n).toEqual(v);
  });

  it.each(NO_EXISTE.map((c) => [nombre(c), c] as const))("lo que no existe: la vieja, vacía; la general, 404: %s", async (_n, c) => {
    const v = await vieja(c);
    const padre = await vieja({ nivel: c.nivel, codigo: c.codigo, tolerancia: c.tolerancia, fuente: c.fuente });
    // O el padre no existe (vacía), o la pieza que no existe no cambia nada.
    expect(v.features.length === 0 || JSON.stringify(v.features[0].geometry) === JSON.stringify(padre.features[0]?.geometry)).toBe(true);
    expect(await leerContornoEfectivo(peticion(c))).toMatchObject({ ok: false, estado: 404 });
  });

  it("muchas piezas: 150 municipios que salen de su provincia y 40 que entran en otra", async () => {
    for (const c of [
      { nivel: "provincia", codigo: "09", sin: await municipios("09", 150), tolerancia: 0.005 },
      { nivel: "provincia", codigo: "09", con: await municipios("42", 40), tolerancia: 0.005 },
    ]) {
      const [v, n] = await ambas(c);
      expect(n, nombre(c).slice(0, 60)).toEqual(v);
    }
  });

  it.each(POR_DEFECTO.map(([c, p]) => [nombre(c), c, p] as const))(
    "sin tolerancia pedida, la del nivel de la ubicación: el contorno que pedía el cliente: %s",
    async (_n, c, p) => {
      const [v, n] = await Promise.all([vieja(c), general(peticion(c, null, p))]);
      expect(n.tolerancia).toBe(c.tolerancia);
      expect(n.features[0].geometry).toEqual(v.features[0].geometry);
    },
  );

  it("España sin tolerancia pedida: la de un país (0,05; el cliente mandaba la de la nación, 0,02)", async () => {
    const c: Caso = { nivel: "nacion", codigo: "ES", sin: "ccaa:09", tolerancia: 0.05 };
    const n = await general(peticion({ ...c, codigo: "ES" }, null));
    expect(n.tolerancia).toBe(0.05);
    expect(n.features[0].geometry).toEqual((await vieja(c)).features[0].geometry);
  });

  it("España con una región de Francia, sin cartografía pedida: la de la región, la del mapa del mundo", async () => {
    const r = await leerContornoEfectivo({ ubicacion: "id:281531", cartografia: null, profundidad: null, sin: [], con: ["id:564216"], tolerancia: null });
    if (!r.ok) throw new Error(r.mensaje);
    const n = JSON.parse(r.fc) as Coleccion & { cartografia: { id: string } };
    expect(n.cartografia.id).toBe(CGAZ);
    const v = await vieja({ nivel: "pais", codigo: "ESP", con: "adm1:ADM:500", tolerancia: 0.05, fuente: CGAZ });
    expect(n.features[0].geometry).toEqual(v.features[0].geometry);
  });

  it("la nación con una sección (el 503 de prod: más de 60 s) responde en segundos", async () => {
    const t0 = Date.now();
    const n = await general({ ubicacion: "id:281531", cartografia: null, profundidad: null, sin: [], con: ["id:298610"], tolerancia: null });
    expect(Date.now() - t0).toBeLessThan(15_000);
    expect(n.features).toHaveLength(1);
  }, 60_000);

  /** El suelo de la forma general: 0 si acepta `simplify=0`; si no, el que dice su 400. */
  async function sueloGeneral(g: General): Promise<number> {
    const r = await leerContornoEfectivo({ cartografia: null, profundidad: null, sin: [], con: [], ...g, tolerancia: 0 });
    if (r.ok) return 0;
    const m = /simplify mínimo para .*: ([0-9.]+)$/.exec(r.mensaje);
    if (!m) throw new Error(r.mensaje);
    return Number(m[1]);
  }

  /** El suelo de la forma de antes por nivel (su `toleranciaMinima`, que se fue en C10). */
  const SUELO_VIEJO: Record<string, number> = { pais: 0.01, subregion: 0.01, adm1: 0.01 };
  const toleranciaMinima = (nivel: string) => SUELO_VIEJO[nivel] ?? 0;

  it.each([
    ["pais", { ubicacion: "pais:FRA", cartografia: CGAZ }],
    ["pais", { ubicacion: "id:281531", cartografia: NE }],
    ["subregion", { ubicacion: "un_m49:039", cartografia: CGAZ }],
    ["adm1", { ubicacion: "adm1:505", cartografia: CGAZ }],
    ["adm1", { ubicacion: "adm1:139", cartografia: CGAZ }],
    ["adm1", { ubicacion: "adm1:2490", cartografia: CGAZ }],
    ["adm1", { ubicacion: "world_admin_area:5155", cartografia: NE }],
    ["adm2", { ubicacion: "adm2:27602", cartografia: CGAZ }],
    ["adm3", { ubicacion: "adm3:104838", cartografia: CGAZ }],
    ["ccaa", { ubicacion: "ccaa:07" }],
    ["provincia", { ubicacion: "provincia:09" }],
    ["municipio", { ubicacion: "municipio:09059" }],
    // Una virtual: el de su profundidad declarada (un país de divisiones de segundo nivel, sin suelo).
    ["pais", { ubicacion: "VIR:p", profundidad: 0, con: ["adm2:27602"], cartografia: CGAZ }],
    ["subregion", { ubicacion: "VIR:s", profundidad: -1, con: ["pais:ESP"], cartografia: CGAZ }],
    ["ccaa", { ubicacion: "VIR:c", profundidad: 1, con: ["provincia:24"] }],
  ] as [string, Omit<General, "tolerancia">][])(
    "el suelo de la tolerancia de la forma general es el de la vieja: %s %j",
    async (nivelViejo, g) => {
      expect(await sueloGeneral({ ...g, tolerancia: 0 })).toBe(toleranciaMinima(nivelViejo));
    },
  );

  it("el suelo de España en el IGN es el de un país (la vieja, como nación, no tenía)", async () => {
    expect(toleranciaMinima("nacion")).toBe(0);
    expect(await sueloGeneral({ ubicacion: "id:281531", tolerancia: 0 })).toBe(toleranciaMinima("pais"));
  });

  it("de una unidad con frontera en dos fuentes de la lista de su profundidad, gana la primera", async () => {
    const vieja = async (fuente: string) =>
      (JSON.parse(await efectivaVieja({ nivel: "pais", codigo: "ESP", sin: [], con: [], tolerancia: 0.05, fuente })) as {
        features: { geometry: unknown }[];
      }).features[0].geometry;
    const nueva = async (fuentes: string[]) => {
      orden.fuentes = fuentes;
      try {
        const r = await leerContornoEfectivo({
          ubicacion: "id:281531", cartografia: CGAZ, profundidad: null, sin: [], con: [], tolerancia: 0.05,
        });
        if (!r.ok) throw new Error(r.mensaje);
        return (JSON.parse(r.fc) as { features: { geometry: unknown }[] }).features[0].geometry;
      } finally {
        orden.fuentes = null;
      }
    };
    const [ne, cgaz] = await Promise.all([vieja(NE), vieja(CGAZ)]);
    expect(ne).not.toEqual(cgaz);
    expect(await nueva([NE, CGAZ])).toEqual(ne);
    expect(await nueva([CGAZ, NE])).toEqual(cgaz);
  });

  it("la geometría de trabajo de geo.entidad_frontera es la de las tablas de antes (cruda en geo.*, materializada en world.*)", async () => {
    const [r] = await sql<{ distintas: number; total: number }[]>`
      WITH par AS (
        SELECT ca.geom AS vieja, f.geom AS de_trabajo
          FROM geo.comunidad_autonoma ca
          JOIN geo.entidad_frontera f ON f.origen_modelo = 'geo.comunidad_autonoma' AND f.origen_id = ca.id::text
        UNION ALL
        SELECT p.geom, f.geom FROM geo.provincia p
          JOIN geo.entidad_frontera f ON f.origen_modelo = 'geo.provincia' AND f.origen_id = p.id::text
        UNION ALL
        SELECT n.geom, f.geom FROM geo.nacion n
          JOIN geo.entidad_frontera f ON f.origen_modelo = 'geo.nacion' AND f.origen_id = n.id::text
        UNION ALL
        SELECT m.geom, f.geom FROM geo.municipio m
          JOIN geo.entidad_frontera f ON f.origen_modelo = 'geo.municipio' AND f.origen_id = m.id::text
         WHERE m.codigo_ine LIKE '09%'
        UNION ALL
        SELECT s.geom, f.geom FROM geo.seccion_censal s
          JOIN geo.entidad_frontera f ON f.origen_modelo = 'geo.seccion_censal' AND f.origen_id = s.id::text
         WHERE s.codigo_ine LIKE '09059%'
        UNION ALL
        SELECT cb.geom_simple, coalesce(f.geom_simple, f.geom) FROM world.country_boundary cb
          JOIN geo.entidad_frontera f
            ON f.origen_modelo = 'world.country_boundary' AND f.origen_id = cb.country_id::text || ':' || cb.source_id
        UNION ALL
        SELECT sb.geom_simple, coalesce(f.geom_simple, f.geom) FROM world.subregion_boundary sb
          JOIN geo.entidad_frontera f
            ON f.origen_modelo = 'world.subregion_boundary' AND f.origen_id = sb.source_id || ':' || btrim(sb.subregion_code)
        UNION ALL
        SELECT coalesce(a.geom_simplificada, a.geom), coalesce(f.geom_simple, f.geom) FROM world.admin_area a
          JOIN world.country c ON c.id = a.country_id
          JOIN geo.entidad_frontera f ON f.origen_modelo = 'world.admin_area' AND f.origen_id = a.id::text
         WHERE c.iso_a3 IN ('FRA', 'USA', 'ESP') AND a.level <= 2
      )
      SELECT count(*) FILTER (WHERE vieja::bytea IS DISTINCT FROM de_trabajo::bytea)::int AS distintas,
             count(*)::int AS total
        FROM par`;
    expect(r.distintas).toBe(0);
    expect(r.total).toBeGreaterThan(1_000);
  });
});
