// ─────────────────────────────────────────────────────────────────────────────
// Soberanía y país de hoy de las unidades del mapa, de la BD (generalización, fase 6, H11).
//
// El mapa político colorea un territorio dependiente con la familia del color de su soberano
// (Groenlandia como Dinamarca) y una entidad histórica con el color del país de hoy que ES
// (el Imperio ruso como Rusia). Esas correspondencias eran tres tablas escritas a mano en
// `lib/core/coloresPais.ts`; desde la migración 189 son dato: `geo.soberano_en` y `geo.v_pais_actual`,
// que carga `soberania-load` desde `ingest/catalogs/soberania.csv` (la misma lista).
//
// LO QUE SE PONE EN LA FEATURE, con el significado exacto de las tablas, para que no cambie ningún
// color (regla del dueño):
//  · `soberano`: el alfa-3 del soberano si la unidad es un territorio dependiente DE HOY
//    (`geo.soberano_en` en la fecha de hoy con `relacion = 'dependencia'`), y `null` si no. Es la de hoy
//    también en el mapa histórico, como la tabla, que no tenía fecha: de quién dependía en la fecha del
//    mapa lo dice ya `principal` (de `hist.principal_en`), que manda sobre esto en el coloreado.
//  · `paisActual` (solo el mapa histórico): el alfa-3 del país de hoy por un código retirado o por su
//    QID (`geo.v_pais_actual`, sin el método `iso`: el código propio de la feature lo mira el cliente
//    primero, como siempre). Las interpretaciones (Cliopatria…) no lo llevan: hoy tampoco toman color
//    de atlas.
// Solo se ponen si no son nulas (el cliente trata igual una propiedad nula que una ausente): así las
// respuestas de lo demás no cambian. Las tablas a mano de `coloresPais.ts` se fueron tras la prueba de
// equivalencia (2026-12-14); quedan nueve excepciones.
//
// SIN LA 189 (las funciones no están: `to_regprocedure`/`to_regclass`), no se pregunta: sin la
// propiedad, ni dependencias de hoy ni atlas por código retirado o QID (salvo las excepciones). Tras
// aplicarla, como mucho `VIGENCIA_MS` con la marca de antes. Una colección de más de `TOPE_UNIDADES`
// tampoco se pregunta (municipios, secciones: ningún territorio dependiente es una de ellas, y sería
// una llamada por unidad).
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";

/** Lo que vale `haySoberania()` antes de volver a preguntar. */
export const VIGENCIA_MS = 30_000;

/** Por encima de tantas unidades no se pregunta (ver la cabecera). Los países del mundo son ~250. */
export const TOPE_UNIDADES = 1000;

export interface SoberaniaDeUnidad {
  /** Alfa-3 del soberano de un territorio dependiente de hoy, o `null`. */
  soberano: string | null;
  /** `dependencia` si tiene soberano, o `null`. */
  relacion: string | null;
  /** Alfa-3 del país de hoy por un código retirado o un QID, o `null` (solo si se pidió). */
  paisActual: string | null;
}

/** Lo que tiene la BD: la 189 (`hay`) y, desde la 190, la pregunta por lote (`lote`). */
interface MarcaSoberania {
  hay: boolean;
  lote: boolean;
}

let memo: { marca: Promise<MarcaSoberania>; hasta: number } | null = null;

/** ¿Tiene la BD la 189 (y la 190)? Guardado `VIGENCIA_MS`; un error no se guarda. */
function marcaSoberania(): Promise<MarcaSoberania> {
  const ahora = Date.now();
  if (memo && ahora < memo.hasta) return memo.marca;
  const marca = Promise.resolve(
    sql<{ hay: boolean; lote: boolean }[]>`
      SELECT to_regprocedure('geo.soberano_en(bigint,date)') IS NOT NULL
         AND to_regclass('geo.v_pais_actual') IS NOT NULL AS hay,
             to_regprocedure('geo.soberanos_de(bigint[],date)') IS NOT NULL AS lote`,
  ).then(([r]) => ({ hay: r?.hay === true, lote: r?.hay === true && r?.lote === true }));
  const este = { marca, hasta: ahora + VIGENCIA_MS };
  memo = este;
  marca.catch(() => {
    if (memo === este) memo = null;
  });
  return marca;
}

/** ¿Tiene la BD la 189? */
export function haySoberania(): Promise<boolean> {
  return marcaSoberania().then((m) => m.hay);
}

/** Olvida la marca guardada (tests). */
export function olvidarSoberania(): void {
  memo = null;
}

/**
 * La soberanía de hoy (y, con `conPaisActual`, el país de hoy) de cada entidad, por su id; `null` si
 * no se pregunta (sin la 189, o más de `TOPE_UNIDADES`): entonces las features no llevan la propiedad.
 */
export async function soberaniaDe(
  ids: readonly number[],
  conPaisActual: boolean,
): Promise<Map<number, SoberaniaDeUnidad> | null> {
  const unicos = [...new Set(ids)];
  if (unicos.length === 0 || unicos.length > TOPE_UNIDADES) return null;
  const marca = await marcaSoberania();
  if (!marca.hay) return null;
  // El SQL nombra objetos de la 189 (y de la 190): solo se construye cuando están (`marcaSoberania`).
  // Con la 190, una sola llamada por lote (`geo.soberanos_de`, las mismas filas que `geo.soberano_en`
  // una a una: ~15 ms en los 238 países frente a ~70-160 ms); sin ella (una BD en la 189), una por
  // unidad. El resultado es el mismo.
  const lista = unicos as number[];
  const soberanos = marca.lote
    ? sql`LEFT JOIN (
            SELECT DISTINCT ON (s.entidad_id) s.entidad_id, s.alpha3, s.relacion
              FROM geo.soberanos_de(${lista}::bigint[], CURRENT_DATE) s
             WHERE s.relacion = 'dependencia' AND s.alpha3 IS NOT NULL
             ORDER BY s.entidad_id
          ) so ON so.entidad_id = u.id`
    : sql`LEFT JOIN LATERAL (
            SELECT s.alpha3, s.relacion FROM geo.soberano_en(u.id, CURRENT_DATE) s
             WHERE s.relacion = 'dependencia' AND s.alpha3 IS NOT NULL
             LIMIT 1
          ) so ON true`;
  const filas = await sql<{ entidad_id: string | number; soberano: string | null; relacion: string | null; pais_actual: string | null }[]>`
    SELECT u.id AS entidad_id, so.alpha3 AS soberano, so.relacion,
           ${conPaisActual ? sql`pa.alpha3` : sql`NULL::text`} AS pais_actual
      FROM unnest(${lista}::bigint[]) AS u(id)
      ${soberanos}
      ${
        conPaisActual
          ? sql`LEFT JOIN LATERAL (
                  SELECT p.alpha3 FROM geo.v_pais_actual p
                   WHERE p.entidad_id = u.id AND p.metodo <> 'iso'
                   ORDER BY (p.metodo = 'codigo_antiguo') DESC, p.alpha3
                   LIMIT 1
                ) pa ON true`
          : sql``
      }`;
  return new Map(
    filas.map((f) => [
      Number(f.entidad_id),
      { soberano: f.soberano, relacion: f.soberano ? f.relacion : null, paisActual: f.pais_actual },
    ]),
  );
}
