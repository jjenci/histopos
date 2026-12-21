// Qué dice cada fuente de una entidad en una fecha, para la ficha (160).
//
// Una entidad de `geo.entidad` es una polity de OHM. Las otras fuentes no escriben sobre ella:
// cada una tiene su unidad y sus lindes, y lo único que las une es una fila de
// `hist.equivalencia` con su evidencia. Por eso la respuesta es una lista por fuente, con el
// método y la evidencia a la vista: no son datos de la misma cosa hasta que alguien mira por
// qué se dice que lo son. Sin geometrías: son megabytes, y la ficha solo cuenta.

import { sql } from "@/lib/db";
import { conObjetoOpcional } from "@/lib/esquemaOpcional";
import { seSirvenNoComerciales } from "@/lib/datos/licencia";
import { cartografiaDelModelo, cartografiasConInterpretacion } from "@/lib/core/cartografias";
import { asegurarCartografias } from "@/lib/catalogo/metaDatoServidor";
import type { FuenteHistDeEntidad } from "@/lib/types";

/** Sin la 160 no hay nada que decir: la ficha sigue sin esta sección, no da un 500. */
const OBJETOS_160 = [
  "hist.v_interpretacion_licencia",
  "hist.equivalencia",
  "hist.instantanea_en",
  "hist.v_polity",
  "hist.v_tie_interp",
  "hist.v_shape_interp",
] as const;

type Fila = {
  interpretacion: string; fuente: string; nombre: string | null; codigo: string | null;
  vigencia_desde: string | null; vigencia_hasta: string | null; precision: string | null;
  certainty: string | null; src_ref: string | null; locator: string | null; licencia: string;
  licencia_url: string | null; atribucion: string; aviso: string | null; origen_url: string | null;
  relacion: string | null; metodo: string | null; evidencia: string | null; iou: string | null;
  confidence: string | null;
};

/** A texto en el SQL, con ` BC` detrás, como la ficha: el driver no sabe leer un a. C. */
const fechaTexto = (columna: ReturnType<typeof sql>) => sql`
  (to_char(${columna}, 'YYYY-MM-DD') || CASE WHEN ${columna} < '0001-01-01'::date THEN ' BC' ELSE '' END)`;

/**
 * Las fuentes permitidas que hablan de la entidad en `fecha` (la forma de `fechaDeAsOf`).
 *
 * Una fila por interpretación aunque varias unidades suyas equivalgan a la misma entidad en
 * esa fecha: gana la que tiene linde, y después el método más fuerte. Si tiene equivalencia
 * vigente y ninguna linde (un hueco de la fuente), la fila sale con `srcRef` nulo: eso también
 * es lo que dice la fuente. Con una fuente de instantáneas la fecha es la de la foto elegida,
 * así que antes de la primera no dice nada.
 */
async function interpretacionesDeEntidad(entidad: number, fecha: string): Promise<Fila[]> {
  // Las interpretaciones propias de las cartografías con fecha declaradas (`lib/core/cartografias.ts`).
  const permitidas = cartografiasConInterpretacion().map((c) => c.interpretacion as string);
  if (permitidas.length === 0) return [];
  const noComercial = seSirvenNoComerciales();
  return sql<Fila[]>`
    WITH lic AS MATERIALIZED (
      SELECT l.interpretation_id, l.interpretacion, l.label, l.licencia_spdx, l.licencia_url,
             l.atribucion, NULLIF(btrim(l.aviso), '') AS aviso, l.origen_url,
             hist.instantanea_en(l.interpretacion, ${fecha}::text::date) AS d
        FROM hist.v_interpretacion_licencia l
       WHERE l.interpretacion = ANY(${permitidas}::text[])
         AND (${noComercial}::boolean OR NOT l.no_comercial)
    ),
    elegidas AS (
      SELECT DISTINCT ON (l.interpretacion)
             l.*, q.polity_id, q.relacion, q.metodo, q.evidencia, q.iou, q.confidence,
             sh.src_ref, sh.locator, sh."precision", sh.certainty, sh.start_earliest, sh.end_latest
        FROM lic l
        JOIN hist.equivalencia q
          ON q.interpretation_id = l.interpretation_id AND q.relacion = 'misma'
         AND q.possible @> l.d
        JOIN geo.entidad_codigo k
          ON k.esquema = 'hist_polity' AND k.entidad_id = ${entidad} AND k.codigo = q.destino_id::text
        LEFT JOIN LATERAL (
          SELECT s.src_ref, s.locator, s."precision", s.certainty, s.start_earliest, s.end_latest
            FROM hist.v_tie_interp t
            JOIN hist.v_shape_interp s
              ON s.interpretacion = l.interpretacion AND s.territory_id = t.territory_id
           WHERE t.interpretacion = l.interpretacion AND t.subject_id = q.polity_id
             AND t.tie_type = 'sovereign_of'
             AND s.possible @> l.d AND s."precision" <> 'unknown'
           -- La regla de \`hist.shape_de\`: la cierta y, entre ellas, la más ajustada.
           ORDER BY (t.possible @> l.d) DESC, (s.certain @> l.d) DESC,
                    COALESCE(upper(s.possible) - lower(s.possible), 2147483647), s.id
           LIMIT 1
        ) sh ON true
       ORDER BY l.interpretacion,
                (sh.src_ref IS NOT NULL) DESC,
                array_position(ARRAY['revision_humana', 'qid_verificado', 'cruce_chronoatlas', 'nombre_vigencia_iou'], q.metodo),
                q.iou DESC NULLS LAST,
                q.polity_id
    )
    SELECT e.interpretacion, e.label AS fuente,
           (SELECT n.name FROM hist.v_name_interp n
             WHERE n.interpretacion = e.interpretacion AND n.entity_id = e.polity_id
             ORDER BY (n.lang = 'es') DESC, (n.lang = 'en') DESC, n.is_primary DESC, n.name
             LIMIT 1) AS nombre,
           -- El mismo código que \`hist.shape_de\`, para que la ficha y el mapa casen.
           COALESCE((SELECT c.scheme || ':' || c.code FROM hist.v_entity_code_interp c
                      WHERE c.interpretacion = e.interpretacion AND c.entity_id = e.polity_id
                        AND c.scheme NOT IN ('seshat', 'wikidata_fuente')
                      ORDER BY c.is_primary DESC, c.scheme, c.code
                      LIMIT 1),
                    'hist_polity:' || e.polity_id) AS codigo,
           ${fechaTexto(sql`COALESCE(e.start_earliest, p.start_earliest)`)} AS vigencia_desde,
           ${fechaTexto(sql`COALESCE(e.end_latest, p.end_latest)`)} AS vigencia_hasta,
           COALESCE(e."precision", p."precision") AS "precision", e.certainty, e.src_ref, e.locator,
           e.licencia_spdx AS licencia, e.licencia_url, e.atribucion, e.aviso, e.origen_url,
           e.relacion, e.metodo, e.evidencia, e.iou::text AS iou, e.confidence
      FROM elegidas e
      LEFT JOIN hist.polity p ON p.entity_id = e.polity_id
     ORDER BY e.label
  `;
}

/**
 * La fila de la cartografía del modelo (OHM, la que dibuja la interpretación por defecto:
 * `cartografiaDelModelo`): lo que el mapa histórico dibuja de la entidad en esa fecha. Sale también
 * si la polity existe en esa fecha y no tiene linde; si no existe, OHM no dice nada de ella.
 */
async function ohmDeEntidad(entidad: number, fecha: string): Promise<Fila[]> {
  const cartografia = cartografiaDelModelo();
  if (cartografia === null) return [];
  return sql<Fila[]>`
    SELECT ${cartografia}::text AS interpretacion, ws.name AS fuente,
           (SELECT n.name FROM hist.v_name n
             WHERE n.entity_id = p.entity_id
             ORDER BY (n.lang = 'es') DESC, (n.lang = 'en') DESC, n.is_primary DESC, n.name
             LIMIT 1) AS nombre,
           -- Como la nombra el mapa histórico: la clave de su entidad (fase 3, C3).
           'id:' || k.entidad_id AS codigo,
           ${fechaTexto(sql`COALESCE(sh.start_earliest, p.start_earliest)`)} AS vigencia_desde,
           ${fechaTexto(sql`COALESCE(sh.end_latest, p.end_latest)`)} AS vigencia_hasta,
           COALESCE(sh."precision", p."precision") AS "precision", sh.certainty, sh.src_ref,
           NULL::text AS locator,
           ws.license AS licencia, ws.license_url AS licencia_url, ws.attribution AS atribucion,
           NULL::text AS aviso, ws.homepage_url AS origen_url,
           NULL::text AS relacion, NULL::text AS metodo, NULL::text AS evidencia, NULL::text AS iou,
           sh.confidence
      FROM geo.entidad_codigo k
      JOIN hist.v_polity p ON p.entity_id::text = k.codigo
      JOIN world.source ws ON ws.source_id = ${cartografia}
      LEFT JOIN LATERAL (
        SELECT s.src_ref, s."precision", s.certainty, s.confidence, s.start_earliest, s.end_latest
          FROM hist.v_tie t
          JOIN hist.v_shape s ON s.territory_id = t.territory_id
         WHERE t.subject_id = p.entity_id AND t.tie_type = 'sovereign_of'
           AND s.possible @> ${fecha}::text::date AND s."precision" <> 'unknown'
         ORDER BY (t.possible @> ${fecha}::text::date) DESC, (s.certain @> ${fecha}::text::date) DESC,
                  COALESCE(upper(s.possible) - lower(s.possible), 2147483647), s.id
         LIMIT 1
      ) sh ON true
     WHERE k.entidad_id = ${entidad} AND k.esquema = 'hist_polity'
       AND (sh.src_ref IS NOT NULL OR p.possible @> ${fecha}::text::date)
     ORDER BY (sh.src_ref IS NOT NULL) DESC, p.entity_id
     LIMIT 1
  `;
}

/** Lo que dice cada fuente permitida de la entidad en la fecha. OHM primero, si habla de ella. */
export async function getFuentesDeEntidad(entidad: number, fecha: string): Promise<FuenteHistDeEntidad[]> {
  await asegurarCartografias();
  const filas = await conObjetoOpcional(
    OBJETOS_160,
    async () => [...(await ohmDeEntidad(entidad, fecha)), ...(await interpretacionesDeEntidad(entidad, fecha))],
    [] as Fila[],
  );
  return filas.map((f) => ({
    interpretacion: f.interpretacion,
    fuente: f.fuente,
    nombre: f.nombre,
    codigo: f.codigo,
    vigenciaDesde: f.vigencia_desde,
    vigenciaHasta: f.vigencia_hasta,
    precision: f.precision,
    certainty: f.certainty,
    srcRef: f.src_ref,
    locator: f.locator,
    licencia: f.licencia,
    licenciaUrl: f.licencia_url,
    atribucion: f.atribucion,
    aviso: f.aviso,
    origenUrl: f.origen_url,
    relacion: f.relacion,
    metodo: f.metodo,
    evidencia: f.evidencia,
    iou: f.iou === null ? null : Number(f.iou),
    confidence: f.confidence,
  }));
}
