// ─────────────────────────────────────────────────────────────────────────────
// Las fronteras de una cartografía CON FECHA, de la BD (generalización, fase 6, H4).
//
// Lo que antes eran unas 770 líneas de SQL propias en `lib/queries.ts` (`getGeomPaisesHist` para
// OpenHistoricalMap, `getGeomPaisesInterp` para las interpretaciones, `getMapaHistDeEntidad`) es
// desde la migración 189 dos funciones de la BD, iguales para cualquier cartografía con fecha:
//   · `geo.fronteras_en(cartografia, fecha, tolerancia, bbox, lang)`: una fila por unidad dibujada,
//     con su geometría ya simplificada (la escalera de siempre, o `geo.frontera_resolucion`);
//   · `geo.mapa_de_entidad(entidad)`: dónde abrir el mapa histórico para enseñar una entidad.
// Qué unidades, con qué nombre (`geo.nombre_en`), qué soberano y qué geometría lo decide la BD; la
// app se queda con lo suyo: armar las features con la forma de siempre, `ST_AsGeoJSON(geom, 6)`, el
// crédito de la capa y la caché (`geometria.ts`).
//
// UN SOLO SITIO LEE LAS COLUMNAS DE `geo.fronteras_en`: `unidades` (abajo). Si la función cambia el
// nombre de una columna, se cambia ahí y solo ahí; las dos formas de colección leen los nombres de
// `unidades`, no los de la función.
//
// LAS DOS FORMAS, las de siempre, para que el mapa, la leyenda y el export no noten el cambio:
//   · la de la cartografía del modelo (la interpretación por defecto, OpenHistoricalMap): `codigo`
//     (alfa-3) repetido en `codigo_iso`/`iso_a3` para el color de atlas, `principal` y `relacion`;
//   · la de una interpretación propia (Cliopatria…): sin `iso_a3` (no casan con indicadores), con
//     `fuente`, `licencia` y `instantanea` en cada feature y, en la colección, `fuente`,
//     `fecha_efectiva` y `credito`. La licencia y el crédito siguen saliendo de
//     `hist.v_interpretacion_licencia`, como antes de H4: la puerta única de licencias es de H2.
// `soberano` y `pais_actual` de `geo.fronteras_en` NO se leen: la soberanía que lleva la feature es la
// de `soberaniaDe` (`./soberania`, H11), que no es la misma (la de hoy, no la de la fecha) y de la que
// dependen los colores del mapa político.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";

/** Lo que se le pide a `geo.fronteras_en`. */
export interface PeticionFronterasEn {
  /** La cartografía con fecha (`geo.cartografia.id`), ya resuelta y con su licencia comprobada. */
  cartografia: string;
  /** La fecha como la escribe `fechaPostgres` (`1900-07-01`, `0044-07-01 BC`). */
  fecha: string;
  /** Grados de simplificación (la tolerancia del lado de los países del mundo). */
  tolerancia: number;
  /** Idioma de los nombres (`geo.nombre_en`): `es` o `en`. */
  lang: string;
}

/**
 * Las unidades de `geo.fronteras_en` con los nombres que usa este módulo, en el orden en que las da la
 * función (`orden`). El ÚNICO sitio que nombra sus columnas.
 *
 * La fecha va por texto: con el cast directo a `date`, el driver serializa el parámetro con el `Date` de
 * JS, que no sabe leer un año antes de Cristo (`0044-07-01 BC`).
 */
const unidades = (p: PeticionFronterasEn) => sql`
  SELECT f.ordinality AS orden,
         f.clave, f.entidad_id, f.nombre, f.codigo, f.esquema, f.qid, f.tipo, f.tipo_etiqueta,
         f.vigencia_desde, f.vigencia_hasta, f."precision", f.certainty, f.src_ref, f.locator,
         f.boundary_kind, f.principal, f.relacion, f.fuente, f.instantanea, f.fecha_efectiva, f.geom
    FROM geo.fronteras_en(${p.cartografia}::text, ${p.fecha}::text::date, ${p.tolerancia}::float8,
                          NULL::float8[], ${p.lang}::text) WITH ORDINALITY AS f`;

/**
 * Las fronteras de la cartografía del modelo (la interpretación por defecto) en una fecha, como texto
 * de una `FeatureCollection`. Cada feature con `id` = su entidad (o su clave si no la tiene) y `clave`
 * = la de su entidad (`id:N`); `principal` es la clave de la feature de ESTE mapa que dibuja a su
 * soberano en esa fecha (la resuelve la función).
 */
export async function fronterasDelModelo(p: PeticionFronterasEn): Promise<string> {
  const [row] = await sql<[{ fc: string }]>`
    WITH u AS MATERIALIZED (${unidades(p)})
    SELECT json_build_object(
      'type', 'FeatureCollection',
      'features', COALESCE(json_agg(json_build_object(
        'type', 'Feature',
        'id', COALESCE(to_json(u.entidad_id), to_json(u.clave)),
        'properties', json_build_object(
          'clave', u.clave,
          'codigo', u.codigo,
          'esquema', u.esquema,
          'codigo_iso', u.codigo,
          'iso_a3', u.codigo,
          'entidad_id', u.entidad_id,
          'nombre', u.nombre,
          'qid', u.qid,
          'tipo', u.tipo,
          'tipo_etiqueta', u.tipo_etiqueta,
          'vigencia_desde', u.vigencia_desde,
          'vigencia_hasta', u.vigencia_hasta,
          'precision', u."precision",
          'certainty', u.certainty,
          'src_ref', u.src_ref,
          'principal', u.principal,
          'relacion', u.relacion
        ),
        'geometry', ST_AsGeoJSON(u.geom, 6)::json
      ) ORDER BY u.orden), '[]'::json)
    )::text AS fc
    FROM u
  `;
  return row.fc;
}

/**
 * Las fronteras de UNA interpretación propia en una fecha (`interpretacion`: su clave en
 * `hist.interpretation`, la que declara el catálogo de cartografías), como texto de una
 * `FeatureCollection`: nunca dos interpretaciones a la vez, que es la garantía de no mezclar licencias.
 *
 * `fuente` y `fecha_efectiva` van en la colección porque el mapa tiene que decir qué está enseñando:
 * con una fuente de instantáneas la fecha efectiva es la foto elegida, que puede estar a décadas de lo
 * pedido (`null` si no hay ninguna linde). `credito` viaja con las lindes: la licencia obliga a que
 * vayan juntas. La `clave` es la de la unidad en su fuente (`cliopatria:Roman Empire`) y `entidad_id`
 * la `geo.entidad` a la que equivale en esa fecha, si se ha podido casar.
 */
export async function fronterasDeInterpretacion(p: PeticionFronterasEn, interpretacion: string): Promise<string> {
  const [row] = await sql<[{ fc: string }]>`
    WITH lic AS MATERIALIZED (
      SELECT * FROM hist.v_interpretacion_licencia
       WHERE interpretacion = ${interpretacion}
    ),
    u AS MATERIALIZED (${unidades(p)}),
    efectiva AS MATERIALIZED (SELECT max(u.fecha_efectiva) AS d FROM u)
    SELECT json_build_object(
      'type', 'FeatureCollection',
      'fuente', ${p.cartografia}::text,
      -- Con el signo delante si es a. C., que es como lo escribe \`asOf\`.
      'fecha_efectiva', (SELECT CASE WHEN d < '0001-01-01'::date THEN '-' ELSE '' END || to_char(d, 'YYYY-MM-DD')
                           FROM efectiva),
      'credito', (SELECT json_build_object(
        'sourceId', lic.interpretacion,
        'nombre', lic.label,
        'atribucion', lic.atribucion,
        'licencia', lic.licencia_spdx,
        'licenciaUrl', lic.licencia_url,
        'origenUrl', lic.origen_url,
        'codigoUrl', lic.codigo_url,
        'aviso', NULLIF(btrim(lic.aviso), ''),
        'noComercial', lic.no_comercial,
        'shareAlike', lic.share_alike,
        'copyleft', COALESCE(lic.copyleft, false),
        'modoTemporal', lic.modo_temporal
      ) FROM lic),
      'features', COALESCE((
        SELECT json_agg(json_build_object(
          'type', 'Feature',
          'id', u.clave,
          'properties', json_build_object(
            'clave', u.clave,
            'nombre', u.nombre,
            'entidad_id', u.entidad_id,
            'fuente', u.fuente,
            'licencia', lic.licencia_spdx,
            'src_ref', u.src_ref,
            'locator', u.locator,
            'precision', u."precision",
            'certainty', u.certainty,
            'boundary_kind', u.boundary_kind,
            'tipo', u.tipo,
            'tipo_etiqueta', u.tipo_etiqueta,
            'vigencia_desde', u.vigencia_desde,
            'vigencia_hasta', u.vigencia_hasta,
            'instantanea', u.instantanea
          ),
          'geometry', ST_AsGeoJSON(u.geom, 6)::json
        ) ORDER BY u.orden)
        FROM u
        CROSS JOIN lic
      ), '[]'::json)
    )::text AS fc
  `;
  return row.fc;
}

/** Dónde abrir el mapa histórico para enseñar una entidad: su clave y una fecha. */
export interface MapaHistDeEntidad {
  /** La `clave` con la que la dibuja el mapa histórico: la de la entidad, `id:N`. */
  codigo: string;
  /** Un `asOf` tal como lo acepta la URL (`1950-06-15`, `-0044-03-15`). */
  asOf: string;
}

/**
 * La fecha en la que el mapa histórico DIBUJA una entidad, o `null` si no la dibuja nunca (una
 * organización sin territorio, una entidad moderna): `geo.mapa_de_entidad`, el punto medio del tramo
 * más reciente en que una linde suya se dibuja y ella es soberana del territorio. Es el camino de
 * vuelta de «Ver en el explorador» de las entidades sin posición hoy (Yugoslavia, Prusia…).
 */
export async function mapaHistDeEntidad(entidadId: number): Promise<MapaHistDeEntidad | null> {
  const [r] = await sql<{ clave: string; fecha_texto: string | null }[]>`
    SELECT m.clave, m.fecha_texto FROM geo.mapa_de_entidad(${entidadId}::bigint) m
  `;
  if (!r?.fecha_texto) return null;
  return { codigo: r.clave, asOf: r.fecha_texto };
}
