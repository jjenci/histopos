// ─────────────────────────────────────────────────────────────────────────────
// LO QUE LEE DE LA BD el proveedor de «quién gobierna» (generalización, fase 6, H6). Solo consultas,
// sin decisiones: qué se sirve y cómo lo decide `proveedor.ts`.
//
// El contrato es el de la migración 188 de la ingesta:
//   · `hist.gobierno_celdas(entidades[], fecha, heredar)`: una fila como mucho por entidad pedida (la
//     que elegía `getGobiernos`: mandato propio antes que heredado, con la precedencia de
//     `hist.gobierno_en`), con el detalle del mandato, su partido, su color, sus licencias y las
//     fuentes del registro de las que sale (`raw_source_ids`);
//   · `hist.gobierno_cambios(entidades[], desde, hasta, heredar)`: los tramos en que la celda no cambia.
// Los nombres los da en español; el inglés lo pone la app (`nombreComunEn`). La resolución de las claves
// que nombra el mapa (`ccaa:09`, `adm1:<id>`, `id:N`) se queda aquí, en la app.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";

/** Una fila de `hist.gobierno_celdas` como la lee la app (fechas en `AAAA-MM-DD`, ids como número). */
export interface FilaCeldaGobierno {
  /** La fecha a la que se preguntó (una de las pedidas). */
  fecha: string;
  entidad_id: number;
  entidad_origen_id: number | null;
  origen_nombre: string | null;
  rol: string | null;
  persona: string | null;
  qid_persona: string | null;
  partido_id: string | null;
  partido: string | null;
  sigla: string | null;
  color_hex: string | null;
  posicion: string | null;
  posicion_label: string | null;
  posicion_eje: number | null;
  bloque: string | null;
  desde: string | null;
  hasta: string | null;
  precision: string | null;
  cierto: boolean | null;
  fuente_mandato: string | null;
  fuente_partido: string | null;
  licencias: string[] | null;
  raw_source_ids: string[] | null;
  motivo_partido: string | null;
  /** La categoría: el id del partido; `null` sin partido. */
  valor: string | null;
}

/**
 * El nombre común de una persona o partido con el inglés delante (el de `hist.v_name`); sin ninguno, el
 * que dio la función (la regla de siempre de la lente).
 */
const nombreComunEn = (entidad: unknown, suyo: unknown) => sql`
  COALESCE(
    (SELECT n.name FROM hist.v_name n
      WHERE n.entity_id = ${entidad as never} AND n.name_kind = 'common'
      ORDER BY (n.lang = 'en') DESC NULLS LAST, n.is_primary DESC, n.name LIMIT 1),
    ${suyo as never})`;

/**
 * Las celdas de unas entidades en unas fechas (`AAAA-MM-DD`): una llamada a `hist.gobierno_celdas` por
 * fecha, en UNA consulta. Con `lang='en'`, la persona y el partido con su nombre inglés.
 */
export async function leerCeldasGobierno(
  entidades: readonly number[],
  fechas: readonly string[],
  heredar: boolean,
  lang?: "en",
): Promise<FilaCeldaGobierno[]> {
  if (entidades.length === 0 || fechas.length === 0) return [];
  const persona = lang === "en" ? nombreComunEn(sql`c.persona_id`, sql`c.persona`) : sql`c.persona`;
  const partido = lang === "en" ? nombreComunEn(sql`c.partido_id`, sql`c.partido`) : sql`c.partido`;
  const filas = await sql<(Omit<FilaCeldaGobierno, "entidad_id" | "entidad_origen_id"> & { entidad_id: string; entidad_origen_id: string | null })[]>`
    SELECT d.t AS fecha,
           c.entidad_id::text AS entidad_id, c.entidad_origen_id::text AS entidad_origen_id, c.origen_nombre,
           c.rol, ${persona} AS persona, c.qid_persona,
           c.partido_id::text AS partido_id, ${partido} AS partido, c.sigla, c.color_hex,
           c.posicion, c.posicion_label, c.posicion_eje, c.bloque,
           to_char(c.desde, 'YYYY-MM-DD') AS desde, to_char(c.hasta, 'YYYY-MM-DD') AS hasta,
           c."precision", c.cierto, c.fuente_mandato, c.fuente_partido, c.licencias, c.raw_source_ids,
           c.motivo_partido, c.valor
      FROM unnest(${fechas as string[]}::text[]) AS d(t)
      CROSS JOIN LATERAL hist.gobierno_celdas(${entidades as number[]}::bigint[], d.t::date, ${heredar}) AS c`;
  return filas.map((f) => ({
    ...f,
    entidad_id: Number(f.entidad_id),
    entidad_origen_id: f.entidad_origen_id !== null ? Number(f.entidad_origen_id) : null,
  }));
}

/** Los roles de un mandato que cuentan como «quién gobierna» (los de `hist.gobierno_en`). */
const ROLES_GOBIERNO = ["head_of_government", "head_of_state"];
/** El esquema de `geo.entidad_codigo` que enlaza una entidad con su polity de `hist` (el de `hist.gobierno_en`). */
const ESQUEMA_POLITY = "hist_polity";
/** La fuente del registro de lo editorial (una afirmación sin fuente: `hist.v_mandato.editorial`). */
const FUENTE_EDITORIAL = "datamaps_editorial";

/**
 * Los días en que cambia ALGUNA celda de «quién gobierna» (`AAAA-MM-DD`, después de Cristo, en orden):
 * los extremos de los tramos de `hist.gobierno_cambios` sin heredar de todas las entidades con un
 * mandato propio. Lo heredado solo cambia cuando cambia lo de la unidad de la que hereda, que está entre
 * ellas: entre dos de estos días, ninguna celda cambia.
 */
export async function leerDiasDeCambio(): Promise<string[]> {
  const filas = await sql<{ dia: string }[]>`
    WITH polities AS (
      SELECT DISTINCT v.polity_id FROM hist.v_mandato v WHERE v.role = ANY(${ROLES_GOBIERNO}::text[])
    ), ents AS (
      SELECT e.id FROM geo.entidad e JOIN polities p ON p.polity_id = e.entity_id
      UNION
      SELECT c.entidad_id FROM geo.entidad_codigo c JOIN polities p ON c.codigo = p.polity_id::text
       WHERE c.esquema = ${ESQUEMA_POLITY}
    )
    SELECT DISTINCT to_char(x.dia, 'YYYY-MM-DD') AS dia
      FROM hist.gobierno_cambios(ARRAY(SELECT id FROM ents), '0001-01-01'::date, '9999-12-31'::date, false) AS t
      CROSS JOIN LATERAL (VALUES (t.desde), (t.hasta)) AS x(dia)
     WHERE x.dia IS NOT NULL AND x.dia >= '0001-01-01'::date AND x.dia < '9999-12-31'::date
     ORDER BY 1`;
  return filas.map((f) => f.dia);
}

/**
 * Las fuentes del registro (`raw.raw_sources.source_id`) de las que puede salir una celda: las de las
 * afirmaciones de los mandatos, las afiliaciones y las posiciones de partido que lee
 * `hist.gobierno_celdas`, y la editorial si alguna es editorial. Con ellas, la licencia de la serie.
 */
export async function leerFuentesGobierno(): Promise<string[]> {
  const filas = await sql<{ id: string }[]>`
    WITH afirmaciones AS (
      SELECT v.assertion_id FROM hist.v_mandato v WHERE v.role = ANY(${ROLES_GOBIERNO}::text[])
      UNION SELECT a.assertion_id FROM hist.v_affiliation a
      UNION SELECT p.assertion_id FROM hist.v_party_position p
    )
    SELECT DISTINCT CASE WHEN a.source_id IS NULL THEN ${FUENTE_EDITORIAL} ELSE s.raw_source_id END AS id
      FROM afirmaciones x
      JOIN hist.assertion a ON a.id = x.assertion_id
      LEFT JOIN hist.source s ON s.entity_id = a.source_id
     ORDER BY 1`;
  return filas.flatMap((f) => (f.id ? [f.id] : []));
}

/** ¿Está el indicador en el catálogo con este dominio? (Sin la 188, no: el proveedor no lo reclama.) */
export async function indicadorEnCatalogo(codigo: string, dominio: string): Promise<boolean> {
  const filas = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM indicadores.indicador i WHERE i.codigo = ${codigo} AND i.dominio = ${dominio}`;
  return (filas[0]?.n ?? 0) > 0;
}
