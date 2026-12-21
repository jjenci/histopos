import { sql } from "./db";
import { conObjetoOpcional } from "./esquemaOpcional";
import { cumpleDefecto, separarDimensiones } from "./core/claveIndicador";
import { anioDeEtiqueta, ordenarConAnio } from "./core/etiquetaPeriodo";
import { tramosDeAnios } from "./core/aniosDelCatalogo";
import { FRECUENCIAS } from "./core/tiempo";
import {
  aRangos,
  elegirFuente,
  type FuenteCandidata,
  type ResolucionFuente,
} from "./core/resolucionFuente";
import {
  fechaPostgres,
  type CamposFuenteHistorica,
  type ModoTemporal,
} from "./core/asOf";
import { cartografiasConFecha, cartografiasConInterpretacion } from "./core/cartografias";
import { asegurarCartografias } from "./catalogo/metaDatoServidor";
import {
  ANIO_DESDE_SIN_FECHA,
  MEDIDA_POBLACION_PROPIA,
  NIVEL_DATO_PUNTOS,
  type PoblacionPunto,
  type PropsPunto,
  type PuntosFC,
} from "./core/puntos";
import { condExpresion } from "./datos/leer";
import { profundidadPorFuente } from "./core/divisionVieja";
import { leerClave } from "./core/clave";
import { hayCanonica } from "./territorios/canonica";
import type { AnioHist } from "./core/historico";
import type {
  Eleccion,
  ReglaEleccion,
  EscenarioConPayload,
  EscenarioResumen,
  TipoEscenario,
  EscenarioVersionInfo,
  FuenteDataset,
  FuenteEnUso,
  IndicadorCobertura,
  IndicadorDisponible,
  IndicadorFuente,
  IndicadorVariante,
  IndicadorExpresion,
  IndicadorNivel,
  VocabularioDimensiones,
  IndicadorCatalogo,
  SavedView,
  SavedViewKind,
  SerieDerivacion,
  SerieProcedencia,
} from "./types";
import type { Clasificacion } from "./clasificacion";
import { ID_CLASIF_SISTEMA } from "./clasificacion";
import type { ClasificacionLicencia, FlagsLicencia } from "./core/licencias";
import type { ReglaIndicadorAdmin } from "./core/reglaAgregacion";
import { decidirCapa, monetiza } from "@/lib/datos/licencia";
import { creditoDeNivel } from "@/lib/territorios/creditoCapa";
import { expresionesDeFilas } from "./core/fuentes";
import { rotulosExpresiones } from "./core/rotuloExpresion";
import { leerEscaleras, nivelesBajo, peldanosDe } from "./territorios/escaleraDato";

// ─────────────────────────────────────────────────────────────────────────────
// Nombres históricos por idioma

/**
 * El idioma en que se eligen los nombres de `hist.*`, de los que hay varios por entidad y sin
 * tabla de traducción: el resto del catálogo se traduce al pintarlo. Ausente = el orden de
 * siempre, con el español delante.
 */
export type LangNombres = "en";

/**
 * La preferencia de idioma de un `ORDER BY` sobre los nombres de `hist.v_name` (alias `n`).
 *
 * Con un `CASE`, no con `(lang = 'es') DESC`: esa comparación da NULL con un nombre sin idioma (el
 * `name` de OHM, en la lengua local), y según dónde vaya el NULL, o gana al español («Deutschland»,
 * «ビルマ國»), o pierde hasta con un idioma cualquiera («Uruguay» → «Irigwe», en criollo haitiano).
 *
 * Español: el español; si no hay, el nombre local si se puede leer («República Dominicana»,
 * «Fürstentum Regensburg»); luego el inglés, y con él los alfabetos que no se pueden leer
 * («Србија и Црна Гора» → «Serbia and Montenegro»). Inglés: el inglés, el español y el local.
 */
export const ordenIdioma = (lang?: LangNombres) =>
  lang === "en"
    ? sql`CASE WHEN n.lang = 'en' THEN 0 WHEN n.lang = 'es' THEN 1 WHEN n.lang IS NULL THEN 2 ELSE 3 END`
    : sql`CASE WHEN n.lang = 'es' THEN 0
               WHEN n.lang IS NULL AND n.name ~ '^[\\x01-\\u024F\\u1E00-\\u1EFF]+$' THEN 1
               WHEN n.lang = 'en' THEN 2
               WHEN n.lang IS NULL THEN 3
               ELSE 4 END`;

/** Un fragmento de SQL. */
type Fragmento = ReturnType<typeof sql>;

// ─────────────────────────────────────────────────────────────────────────────
// Clasificación del sistema (espectro), desde BD (canónica + temporal)

/**
 * Clasificación ideológica "del sistema" vigente en una fecha (por defecto hoy),
 * construida desde `elections.bloque` + `elections.espectro`. Las `siglas` de cada
 * grupo son claves de familia normalizadas; el frontend casa las siglas reales con
 * normalizeSigla.
 */
export async function getClasificacionSistema(fecha?: string): Promise<Clasificacion> {
  const f = fecha ?? new Date().toISOString().slice(0, 10);
  const rows = await sql<{ id: string; label: string; color_hex: string; familias: string[] }[]>`
    SELECT b.id, b.label, b.color_hex,
           COALESCE(array_agg(e.familia ORDER BY e.familia)
                    FILTER (WHERE e.familia IS NOT NULL), '{}') AS familias
    FROM elections.bloque b
    LEFT JOIN elections.espectro e
      ON e.bloque_id = b.id
     AND e.valid_from <= ${f}::date
     AND (e.valid_to IS NULL OR e.valid_to > ${f}::date)
    GROUP BY b.id, b.label, b.color_hex, b.orden
    ORDER BY b.orden
  `;
  return {
    id: ID_CLASIF_SISTEMA,
    label: "Espectro (sistema)",
    fuente: "sistema",
    editable: false,
    grupos: rows.map((r) => ({ id: r.id, label: r.label, color: r.color_hex, siglas: r.familias })),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Elecciones

// La elección sabe de qué jurisdicción es (117) y el país se saca de la entidad de la
// jurisdicción por su código ISO-2 (modelo único, 080/081). Las borradas no se listan.
// La LISTA de elecciones ya no sale de aquí (fase 5, P3a): `/api/elections` es un adaptador de la
// lectura del catálogo (`leerElecciones`, `lib/dominios/electoral/servidor/catalogo.ts`, sobre
// `elections.v_eleccion_periodo`). Esto queda para `getEleccion` (una sola) hasta P11.
const COLUMNAS_ELECCION = sql`
  e.id, e.tipo, e.fecha::text AS fecha, e.denominacion,
  e.jurisdiccion_id,
  (SELECT c.codigo FROM geo.entidad_codigo c
    WHERE c.entidad_id = j.entidad_id AND c.esquema = 'iso_3166_1_alpha2'
    ORDER BY c.primario DESC LIMIT 1) AS pais,
  e.vueltas::int AS vueltas,
  e.escanos_totales::int AS escanos_totales,
  -- Los tiers con circunscripciones cargadas. España entra por vista (no tiene filas en
  -- elections.circunscripcion): un tier, el de siempre.
  COALESCE((SELECT array_agg(DISTINCT ci.tier::int ORDER BY ci.tier::int)
              FROM elections.circunscripcion ci WHERE ci.eleccion_id = e.id), ARRAY[1]) AS tiers,
  (SELECT c.codigo FROM geo.entidad_codigo c
    WHERE c.entidad_id = j.entidad_id AND c.esquema = 'iso_3166_1_alpha3'
    ORDER BY c.primario DESC LIMIT 1) AS pais_iso3,
  -- La clave del país (su entidad, id:N): como lo nombra el mapa desde la fase 3 (C3).
  CASE WHEN j.entidad_id IS NOT NULL THEN 'id:' || j.entidad_id END AS pais_clave,
  j.sistema,
  j.nombre_camara AS camara
`;

export async function getEleccion(id: string): Promise<Eleccion | null> {
  const [[row], reglas] = await Promise.all([
    sql<Eleccion[]>`
      SELECT ${COLUMNAS_ELECCION}
      FROM elections.eleccion e
      LEFT JOIN elections.jurisdiccion j ON j.id = e.jurisdiccion_id
      WHERE e.id = ${id} AND e.deleted_at IS NULL
    `,
    reglasDeElecciones(id),
  ]);
  return row ? conRegla(row, reglas) : null;
}

/** La fila de la elección con su regla (`null` si su jurisdicción no la declara). */
function conRegla(e: Eleccion, reglas: Map<string, ReglaEleccion>): Eleccion {
  return { ...e, regla: reglas.get(e.id) ?? null };
}

/**
 * La regla de reparto de cada elección (156): la de su jurisdicción vigente en la
 * fecha de la elección. Consulta aparte para que una BD sin la 156 (sin la tabla,
 * `42P01`) siga sirviendo la lista: sin regla, la app hace lo de la tarea 12. `id`
 * acota a una elección; `null`, todas las no borradas.
 */
async function reglasDeElecciones(id: string | null): Promise<Map<string, ReglaEleccion>> {
  const out = new Map<string, ReglaEleccion>();
  let rows: ({ eleccion_id: string } & ReglaEleccion)[];
  try {
    rows = await sql<({ eleccion_id: string } & ReglaEleccion)[]>`
      SELECT e.id AS eleccion_id, r.metodo, r.umbral_pct::float8 AS umbral_pct,
             r.umbral_ambito, r.magnitud_origen
      FROM elections.eleccion e
      JOIN elections.regla_reparto r
        ON r.jurisdiccion_id = e.jurisdiccion_id
       AND e.fecha >= r.vigente_desde
       AND (r.vigente_hasta IS NULL OR e.fecha < r.vigente_hasta)
      WHERE e.deleted_at IS NULL ${id === null ? sql`` : sql`AND e.id = ${id}`}
    `;
  } catch (e) {
    if (typeof e === "object" && e !== null && (e as { code?: unknown }).code === "42P01") {
      console.warn("[elecciones] sin elections.regla_reparto (¿falta la migración 156?): elecciones sin regla");
      return out;
    }
    throw e;
  }
  for (const r of rows) {
    out.set(r.eleccion_id, {
      metodo: r.metodo,
      umbral_pct: r.umbral_pct,
      umbral_ambito: r.umbral_ambito,
      magnitud_origen: r.magnitud_origen,
    });
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Geometrías (GeoJSON simplificado)

// ─────────────────────────────────────────────────────────────────────────────
// Geometrías (`getGeom*`): el FeatureCollection sale de Postgres YA SERIALIZADO, como
// texto, y la ruta lo reenvía tal cual. Antes se construía como `jsonb`, el driver lo
// parseaba a objetos JS y `NextResponse.json` lo volvía a stringificar: entre 3 y 5 veces
// el tamaño de la respuesta en memoria por petición (un FC de secciones son 15 MB de texto
// y ~80 MB de objetos). `json` en vez de `jsonb` ahorra además el paso de cada coordenada
// a `numeric` dentro de Postgres; 6 decimales son ~10 cm, más que de sobra para pintar.
// Los del mundo (países, subregiones, divisiones) y los de España (nación, comunidades,
// provincias, municipios y secciones) ya no están aquí: los sirve el camino general
// (`lib/territorios/geometria.ts`); sus adaptadores de la forma vieja (S4a, S4b y S4c) se fueron
// con ella (C14a). Quedan las históricas, que el camino general delega aquí (fase 6).

// ─────────────────────────────────────────────────────────────────────────────
// La fuente de las FRONTERAS es una elección del usuario, no una constante.
//
// `world.country_boundary` tiene clave (country_id, source_id): el modelo siempre
// admitió varias fronteras por país, pero hasta ahora la consulta se quedaba con la
// que hubiera. Y las fuentes no dicen lo mismo: geoBoundaries CGAZ está clipado a
// fronteras internacionales y cubre 198 países; Natural Earth cubre 238 porque
// reconoce entidades sin ISO. Cuál es «la buena» depende de para qué se mire, así
// que la decisión se sube a la interfaz en vez de tomarla en la ingesta.
//
// (geoBoundaries lo llama HPSCU/CGAZ; Overture, *perspectives*).
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Las cartografías CON FECHA (`geo.cartografia.con_fecha`; cuáles, con qué interpretación y con qué
 * esquema de códigos lo declara la BD: `lib/core/cartografias.ts`, fase 4, D9). La del modelo
 * (OpenHistoricalMap: la que dibuja la interpretación por defecto de `hist.*`) y las de una
 * interpretación propia (Cliopatria, CShapes, Historical Basemaps).
 *
 * Sus geometrías NO viven en `world.country_boundary` sino en `hist.territory_shape`,
 * fechadas (`geo.fronteras_en`, `lib/territorios/fronterasEn.ts`: las de una interpretación propia no
 * casan con indicadores, y por eso la del modelo sigue siendo la única con la tercera
 * diferencia). De ahí sus tres diferencias, que la interfaz tiene que decir en pantalla en vez
 * de disimular:
 *
 *  1. **Exige un año** (`asOf`): sin él no hay nada que dibujar, porque cada linde vale
 *     solo para un tramo de tiempo. Es la única fuente que convierte el mapa en una
 *     pregunta con dos coordenadas (qué cartografía y de qué año).
 *  2. **No tiene divisiones internas ni subregiones ONU**: sus entidades son polities
 *     históricos, que no están en `world.country` y por tanto no tienen ni ADM1 ni
 *     padre en la jerarquía. Desglosar y agrupar se apagan, y se dice por qué.
 *  3. **Sus códigos son ISO-3 solo cuando existen** (211 de 1.633 entidades). El resto
 *     llevan su QID de Wikidata o su id de relación de OHM, que ningún indicador
 *     conoce: salen dibujados y sin dato, que es la verdad.
 */

/** Una fuente entre las que el usuario puede elegir para dibujar las fronteras. */
export interface FuenteFronteras extends CamposFuenteHistorica {
  sourceId: string;
  nombre: string;
  proveedor: string | null;
  licencia: string;
  licenciaUrl: string | null;
  atribucion: string;
  urlOficial: string | null;
  version: string | null;
  /** Cuántas ubicaciones dibuja esta fuente en este nivel. `null` si no aplica. */
  cobertura: number | null;
  /**
   * Cuántas divisiones internas (ADM1) publica esta fuente; 0 si ninguna. Lo necesita el
   * menú para no ofrecer «ver sus unidades inferiores» con una cartografía que no las
   * trae: hoy Natural Earth dibuja 238 países y ni una sola región, porque sus 4.596
   * ADM1 están en worldgeo y el script de publicación solo empuja ADM0.
   */
  coberturaAdm1: number | null;
  /**
   * Hasta qué nivel de división (1..5) se puede bajar partiendo de las ADM1 de esta
   * fuente; 0 si no publica ninguna. Se mide BAJANDO por `parent_id`, no contando filas
   * por `source_id`: los ADM3 de gbOpen cuelgan de los ADM2 de CGAZ, así que eligiendo
   * CGAZ se llega a ellos aunque no sean «suyos». Es lo que le dice al cliente cuántos
   * niveles `adm*` tiene sentido ofrecer con esta cartografía.
   */
  profundidadMax: number | null;
  notas: string | null;
}

/**
 * Las fuentes de fronteras disponibles para un nivel, con su licencia y su cobertura.
 *
 * Solo el nivel país es hoy multi-fuente de verdad (`world.*`). Los niveles españoles
 * salen de `geo.*`, donde cada nivel declara UNA geometría (`geo.nivel.geom_source_id`):
 * se devuelve esa única fuente en vez de una lista vacía, para que quien pregunte
 * «¿entre qué puedo elegir aquí?» reciba siempre la respuesta completa —y la interfaz
 * sepa que no hay nada que elegir sin tener que saberse los niveles de memoria.
 */
export async function getFuentesFronteras(nivelWebKey: string): Promise<FuenteFronteras[]> {
  const fuentes = await listarFuentesFronteras(nivelWebKey);
  if (!fuentes.some((f) => f.profundidadMax === null && f.coberturaAdm1 !== null)) return fuentes;
  const profundidad = await getProfundidadDivisiones();
  return fuentes.map((f) =>
    f.profundidadMax === null && f.coberturaAdm1 !== null
      ? { ...f, profundidadMax: profundidad.get(f.sourceId) ?? 0 }
      : f,
  );
}

/**
 * Hasta qué nivel de división (1..5) se baja partiendo de las ADM1 de cada fuente.
 *
 * No se recorre fila a fila: bajar por `parent_id` las ~300.000 divisiones cargadas
 * costaba 4 s por petición (45 con la ingesta escribiendo), y este catálogo lo consulta
 * `/api/geom/fuentes` (y antes, hasta C14a, cada `/api/geom` del mapa mundial). Se recorre por CLASES
 * (fuente, nivel): de cada una se mira UNA fila para saber de qué fuente es su padre,
 * que es un salto de índice. Da por hecho que todas las filas de una clase cuelgan de
 * la misma fuente —así las carga la ingesta: los ADM3 de gbOpen cuelgan de los ADM2 de
 * CGAZ, no de unos sí y otros no—, y es lo que hace que la medida sea exacta y
 * instantánea a la vez.
 */
export async function getProfundidadDivisiones(): Promise<Map<string, number>> {
  const clases = await sql<{ source_id: string; level: number; padre_src: string | null }[]>`
    SELECT c.source_id, c.level,
           (SELECT p.source_id
              FROM world.admin_area h
              JOIN world.admin_area p ON p.id = h.parent_id
             WHERE h.source_id = c.source_id AND h.level = c.level
             LIMIT 1) AS padre_src
      FROM (SELECT DISTINCT source_id, level FROM world.admin_area) c
     ORDER BY c.level
  `;
  return profundidadPorFuente(
    clases.map((c) => ({ sourceId: c.source_id, nivel: c.level, padreSourceId: c.padre_src })),
  );
}

/**
 * El catálogo sin la profundidad de las divisiones: lo que necesita `resolverFuenteFronteras`
 * para saber qué fuentes existen (en `/api/geom/fuentes` y en las cartografías con fecha del camino
 * general de `/api/geom`).
 */
async function listarFuentesFronteras(nivelWebKey: string): Promise<FuenteFronteras[]> {
  // `subregion` no tiene cartografía propia: es la unión de las fronteras de país, así
  // que se elige entre las MISMAS fuentes y cambiar de fuente cambia también el agregado. Los
  // niveles servidos que cuelgan de los países (las divisiones) piden el catálogo de los países
  // (`nivelDelCatalogo`, `lib/query/useFuentesFronteras.ts`): `adm1`…`adm5` ya no llegan aquí desde
  // que se fue la rama de divisiones de `/api/geom` (C14a).
  const delMundo = nivelWebKey === "pais" || nivelWebKey === "subregion";
  if (!delMundo) {
    const unica = await creditoDeNivel(nivelWebKey, null);
    if (!unica) return [];
    return [
      {
        sourceId: unica.sourceId,
        nombre: unica.nombre ?? unica.sourceId,
        proveedor: unica.proveedor,
        licencia: unica.licencia.texto,
        licenciaUrl: null,
        atribucion: unica.licencia.atribucion ?? "",
        urlOficial: unica.urlOficial,
        version: null,
        cobertura: null,
        coberturaAdm1: null,
        profundidadMax: null,
        notas: null,
      },
    ];
  }

  // Se listan las fuentes CON geometría cargada, no el catálogo entero: una fuente
  // registrada y sin fronteras dejaría el mapa en blanco si alguien la eligiera.
  const rows = await sql<{
    source_id: string; name: string; provider: string | null; license: string;
    license_url: string | null; attribution: string; homepage_url: string | null;
    version: string | null; notes: string | null; cobertura: number; cobertura_adm1: number;
  }[]>`
    SELECT s.source_id, s.name, s.provider, s.license, s.license_url, s.attribution,
           s.homepage_url, s.version, s.notes, count(b.country_id)::int AS cobertura,
           COALESCE(a.n, 0)::int AS cobertura_adm1
    FROM world.source s
    JOIN world.country_boundary b ON b.source_id = s.source_id
    LEFT JOIN (
      SELECT source_id, count(*) AS n FROM world.admin_area WHERE level = 1
       GROUP BY source_id
    ) a ON a.source_id = s.source_id
    WHERE b.geom IS NOT NULL
    GROUP BY s.source_id, s.name, s.provider, s.license, s.license_url, s.attribution,
             s.homepage_url, s.version, s.notes, a.n
    -- Primero la cartografía de defecto del catálogo (geo.cartografia.defecto): la decide la BD y
    -- no «la que más cubra», para que cargar una fuente nueva no le cambie el mapa a nadie sin que
    -- alguien lo decida. IS TRUE: sin ninguna marcada, todas empatan y van por nombre.
    ORDER BY (s.source_id = (SELECT c.id FROM geo.cartografia c WHERE c.defecto ORDER BY c.orden, c.id LIMIT 1)) IS TRUE DESC,
             s.name
  `;
  const modernas = rows.map((r) => ({
    sourceId: r.source_id,
    nombre: r.version ? `${r.name} (${r.version})` : r.name,
    proveedor: r.provider,
    licencia: r.license,
    licenciaUrl: r.license_url,
    atribucion: r.attribution,
    urlOficial: r.homepage_url,
    version: r.version,
    cobertura: r.cobertura,
    coberturaAdm1: r.cobertura_adm1,
    // La rellena `getFuentesFronteras`; aquí es «aún sin medir».
    profundidadMax: null,
    notas: r.notes,
  }));

  // Las cartografías con fecha se unen A MANO, y esta es la trampa entera del bloque: la consulta
  // de arriba lista las fuentes contando filas en `world.country_boundary`, y las con fecha no
  // tienen ni una (sus geometrías están en `hist.territory_shape`). Sin este añadido OHM existe en
  // `world.source`, la migración 063 la crea, y NO APARECE en el selector: no falla nada,
  // simplemente no está. Cuáles son lo declara la BD (`lib/core/cartografias.ts`).
  //
  // `subregion` se queda fuera a propósito: las subregiones ONU son un agregado de
  // `world.country`, y los polities históricos no están ahí. Ofrecer la fuente en ese
  // nivel sería ofrecer un mapa vacío.
  if (nivelWebKey !== "pais") return modernas;
  await asegurarCartografias();
  const [delModelo, interpretaciones] = await Promise.all([getFuentesDelModelo(), getFuentesInterpretacion()]);
  return [...modernas, ...delModelo, ...interpretaciones];
}

/**
 * Las entradas del selector de las cartografías con fecha SIN interpretación propia, las que dibujan
 * la interpretación por defecto (OpenHistoricalMap): las declaradas (`cartografiasConFecha`) con su
 * ficha en `world.source` (sin la 063, ninguna).
 *
 * `cobertura` es el número de lindes VIGENTES HOY, no el total de la base (3.800 y pico):
 * en el selector esa columna significa «cuántas ubicaciones dibuja esta fuente», y la
 * respuesta honesta para una fuente fechada es «las de hoy, y otras tantas para cada año
 * que elijas». Las de cada año las dice el rótulo de cobertura, no el selector.
 *
 * `coberturaAdm1 = 0` apaga «ver sus unidades inferiores» por el camino que ya existe.
 */
async function getFuentesDelModelo(): Promise<FuenteFronteras[]> {
  const ids = cartografiasConFecha().filter((c) => c.interpretacion === null).map((c) => c.id);
  if (ids.length === 0) return [];
  const rows = await sql<{
    source_id: string; name: string; provider: string | null; license: string;
    license_url: string | null; attribution: string; homepage_url: string | null;
    version: string | null; notes: string | null; cobertura: number;
  }[]>`
    SELECT s.source_id, s.name, s.provider, s.license, s.license_url, s.attribution,
           s.homepage_url, s.version, s.notes,
           -- Por la vista, no por la tabla: las lindes de las otras fuentes no son de OHM
           -- y esta cifra es la suya.
           (SELECT count(*)::int FROM hist.v_shape sh
             WHERE sh.possible @> current_date AND sh."precision" <> 'unknown') AS cobertura
      FROM world.source s
     WHERE s.source_id = ANY(${ids}::text[])
  `;
  // En el orden declarado (`geo.cartografia.orden`), como las interpretaciones.
  const porId = new Map(rows.map((r) => [r.source_id, r]));
  return ids.flatMap((id) => {
    const r = porId.get(id);
    return r ? [fuenteDelModelo(r)] : [];
  });
}

function fuenteDelModelo(r: {
  source_id: string; name: string; provider: string | null; license: string;
  license_url: string | null; attribution: string; homepage_url: string | null;
  version: string | null; notes: string | null; cobertura: number;
}): FuenteFronteras {
  return {
    sourceId: r.source_id,
    nombre: r.version ? `${r.name} (${r.version})` : r.name,
    proveedor: r.provider,
    licencia: r.license,
    licenciaUrl: r.license_url,
    atribucion: r.attribution,
    urlOficial: r.homepage_url,
    version: r.version,
    cobertura: r.cobertura,
    coberturaAdm1: 0,
    profundidadMax: 0,
    notas: r.notes,
    historica: true,
    modoTemporal: "intervalo",
  };
}

/** Lo que falta en una BD sin la 160, y que no es un fallo: esa capa aún no existe. */
const OBJETOS_FUENTES_HIST = [
  "hist.v_interpretacion_licencia",
  "hist.shape_de",
  "hist.instantanea_en",
  "hist.equivalencia",
] as const;

/**
 * La ficha de una interpretación (`hist.v_interpretacion_licencia`: nombre, enlaces, aviso, modo), con
 * lo que el registro dice de su fuente y su licencia efectiva (`raw.v_licencia_efectiva`, ámbito
 * `fuente`: fase 6, H2).
 */
type FilaFichaInterp = {
  interpretacion: string; label: string; licencia_spdx: string; licencia_url: string;
  origen_url: string; codigo_url: string | null; modo_temporal: ModoTemporal; atribucion: string;
  aviso: string | null; version: string | null; no_comercial: boolean; share_alike: boolean;
  redistribuible: boolean | null; derivable: boolean | null; comercial: boolean | null;
  copyleft: boolean | null; licencia_clasificacion: string | null;
  provider: string | null; official_url: string | null; ingestion_status: string | null;
};

/**
 * Las fichas de `interpretaciones` que la puerta de licencia deja servir (`decidirCapa`), con la 160
 * sin aplicar como lista vacía. Una fuente que no sale de aquí no se lista ni se sirve. La licencia
 * es la efectiva del registro, no una consulta propia.
 */
async function leerFichasInterp(interpretaciones: readonly string[]): Promise<FilaFichaInterp[]> {
  const filas = await conObjetoOpcional(
    OBJETOS_FUENTES_HIST,
    () => sql<FilaFichaInterp[]>`
      SELECT l.interpretacion, l.label, COALESCE(e.licencia_spdx, l.licencia_spdx) AS licencia_spdx,
             l.licencia_url, l.origen_url, l.codigo_url, l.modo_temporal, l.atribucion,
             NULLIF(btrim(l.aviso), '') AS aviso, l.version,
             e.no_comercial, e.share_alike, e.redistribuible, e.derivable, e.comercial, e.copyleft,
             e.licencia_clasificacion, rs.provider, rs.official_url, rs.ingestion_status
        FROM hist.v_interpretacion_licencia l
        JOIN raw.raw_sources rs ON rs.source_id = l.raw_source_id
        JOIN raw.v_licencia_efectiva e ON e.ambito = 'fuente' AND e.clave = l.raw_source_id
       WHERE l.interpretacion = ANY(${[...interpretaciones]}::text[])
       ORDER BY l.label
    `,
    [] as FilaFichaInterp[],
  );
  return filas.filter((f) => decidirCapa({ comercial: f.comercial, noComercial: f.no_comercial }).servir);
}

/**
 * Las interpretaciones que el catálogo puede ofrecer: las permitidas CON lindes cargadas.
 *
 * Se piden las lindes como en las modernas, porque una fuente registrada y sin cargar dejaría
 * el mapa en blanco. `cobertura` es `null`: «cuántas dibuja» depende del año en estas capas, y
 * el número de hoy no dice nada de CShapes, que acaba en 2019. `coberturaAdm1 = 0` apaga «ver
 * sus unidades inferiores» por el camino que ya existe.
 */
async function getFuentesInterpretacion(): Promise<FuenteFronteras[]> {
  const declaradas = cartografiasConInterpretacion().map((c) => c.interpretacion as string);
  if (declaradas.length === 0) return [];
  const permitidas = await leerFichasInterp(declaradas);
  if (permitidas.length === 0) return [];
  const conLindes = await sql<{ interpretacion: string }[]>`
    SELECT i.key AS interpretacion
      FROM hist.interpretation i
     WHERE i.key = ANY(${permitidas.map((f) => f.interpretacion)}::text[])
       AND EXISTS (SELECT 1 FROM hist.territory_shape sh
                     JOIN hist.interpretation_assertion ia ON ia.assertion_id = sh.assertion_id
                    WHERE ia.interpretation_id = i.id)
  `;
  const cargadas = new Set(conLindes.map((f) => f.interpretacion));
  return permitidas
    .filter((f) => cargadas.has(f.interpretacion))
    .map((f) => ({
      sourceId: f.interpretacion,
      nombre: f.label,
      proveedor: f.provider,
      licencia: f.licencia_spdx,
      licenciaUrl: f.licencia_url,
      atribucion: f.atribucion,
      urlOficial: f.official_url ?? f.origen_url,
      version: f.version,
      cobertura: null,
      coberturaAdm1: 0,
      profundidadMax: 0,
      notas: null,
      historica: true,
      interpretacion: f.interpretacion,
      licenciaSpdx: f.licencia_spdx,
      noComercial: f.no_comercial,
      shareAlike: f.share_alike,
      copyleft: f.copyleft === true,
      aviso: f.aviso,
      modoTemporal: f.modo_temporal,
      origenUrl: f.origen_url,
      codigoUrl: f.codigo_url,
    }));
}

/**
 * Traduce lo que pide el cliente a una fuente que existe de verdad.
 *
 * Devuelve `null` cuando se pide una fuente desconocida, y quien llama responde 400:
 * un mapa vacío en silencio es peor que un error: parecería que el mundo no tiene
 * fronteras.
 */
export async function resolverFuenteFronteras(
  nivelWebKey: string,
  pedida: string | null | undefined,
): Promise<string | null> {
  const fuentes = await listarFuentesFronteras(nivelWebKey);
  if (fuentes.length === 0) return null;
  if (pedida) {
    return fuentes.some((f) => f.sourceId === pedida) ? pedida : null;
  }
  // La lista llega con la de defecto del catálogo delante (`listarFuentesFronteras`, ORDER BY); si no
  // está cargada, la primera disponible en vez de un mapa vacío.
  return fuentes[0].sourceId;
}

export type { CoberturaHist, AnioHist } from "./core/historico";

/**
 * Lo que el rótulo cuenta de un año, recontado con la MISMA regla que el mapa: una
 * linde por territorio (`hist.v_shape`, la interpretación por defecto) y, como «sin
 * fecha», solo los territorios que ese año quedan sin dibujar por no tener más que
 * lindes `unknown`. La matview (`hist.cobertura_anual`) contaba filas de
 * `territory_shape` —dos versiones solapadas del mismo territorio eran dos lindes— y
 * «sin fecha» incluía territorios que sí se dibujaban con otra versión fechada.
 *
 * `pct` y `km2` siguen saliendo de la matview: son la unión de todas las versiones
 * fechadas, que sobrecuenta poco donde dos versiones se solapan, y recalcular el área
 * en vivo son minutos de `ST_Union`. Arreglarlo es cosa de la matview (ingesta).
 *
 * Es un fragmento SQL para un `CROSS JOIN LATERAL` sobre una fila con `anio`.
 */
const RECUENTO_HIST = sql`
  SELECT count(DISTINCT sh.territory_id) FILTER (WHERE sh."precision" <> 'unknown') AS n_lindes,
         count(DISTINCT sh.territory_id) FILTER (
           WHERE sh."precision" = 'unknown'
             AND NOT EXISTS (
               SELECT 1 FROM hist.v_shape o
                WHERE o.territory_id = sh.territory_id
                  AND o."precision" <> 'unknown'
                  AND o.possible @> make_date(c.anio, 7, 1))
         ) AS n_sin_fecha
    FROM hist.v_shape sh
   WHERE sh.possible @> make_date(c.anio, 7, 1)
`;

/**
 * `RECUENTO_HIST` para varios años de una vez. Si falla, mapa vacío: quien llama cae
 * a las cifras de la matview, que son peores pero no son ninguna.
 */
async function recontarHist(anios: number[]): Promise<Map<number, { nLindes: number; nSinFecha: number }>> {
  const out = new Map<number, { nLindes: number; nSinFecha: number }>();
  const validos = anios.filter((a) => Number.isInteger(a) && a !== 0);
  if (validos.length === 0) return out;
  try {
    const rows = await sql<{ anio: number; n_lindes: number; n_sin_fecha: number }[]>`
      SELECT c.anio, x.n_lindes::int AS n_lindes, x.n_sin_fecha::int AS n_sin_fecha
        FROM unnest(${validos}::int[]) AS c(anio)
        CROSS JOIN LATERAL (${RECUENTO_HIST}) x
    `;
    for (const r of rows) out.set(r.anio, { nLindes: r.n_lindes, nSinFecha: r.n_sin_fecha });
  } catch {
    // Sin recuento: las cifras de la matview.
  }
  return out;
}

/**
 * TODO el eje de años del mapa histórico, de una vez.
 *
 * Se sirve entero —~700 filas, unos 20 KB— y no año a año A PROPÓSITO: la cinta del
 * tiempo se arrastra, y una petición por cada año que pasa bajo el dedo serían cientos
 * de peticiones para dibujar un rótulo. Con la serie completa en memoria, mover la cinta
 * es aritmética local y solo el MAPA pide datos nuevos.
 *
 * Los años vienen de la matview (también los de antes de Cristo, en negativo); el
 * número de lindes y de «sin fecha» de cada uno se recuenta en vivo con la regla del
 * mapa (`RECUENTO_HIST`, ~0,4 s para todo el eje, una vez por sesión). Un año que el
 * mapa no dibujaría (sin ninguna linde fechada) no entra en el eje; el año 0, tampoco.
 *
 * Vacío si la matview no está poblada: la cinta cae entonces al eje de reserva.
 */
export async function getAniosHist(): Promise<AnioHist[]> {
  try {
    const rows = await sql<{
      anio: number; pct_2020: string; n_lindes: number; n_sin_fecha: number;
    }[]>`
      SELECT anio, pct_2020, n_lindes, n_sin_fecha
        FROM hist.cobertura_anual
       WHERE n_lindes > 0 AND anio <> 0
       ORDER BY anio
    `;
    const recuento = await recontarHist(rows.map((r) => r.anio));
    return rows
      .map((r) => {
        const v = recuento.get(r.anio);
        return {
          anio: r.anio,
          pct: Number(r.pct_2020),
          nLindes: v?.nLindes ?? r.n_lindes,
          nSinFecha: v?.nSinFecha ?? r.n_sin_fecha,
        };
      })
      .filter((a) => a.nLindes > 0);
  } catch {
    return [];
  }
}

/**
 * Lo que `/api/asentamientos` pone en las `properties` de cada punto (`getAsentamientos`): todo lo del
 * punto del mapa (`PropsPunto`) salvo la población de su serie, que es un dato (`/api/datos`, fase 4,
 * D13b), con lo que hace falta para casarla y para la caída de quien no tiene serie.
 */
export type PropsPuntoServido = Omit<PropsPunto, keyof PoblacionPunto> & {
  /** Su entidad (`geo.entidad.id`): con ella se casa su fila de `/api/datos`. */
  entidad: number;
  /** La única cifra de su fuente (`geo.asentamiento.poblacion_ref`): ordena y decide `rango`. */
  poblacion_ref: number | null;
  /** Su año, si la fuente lo sabe. */
  poblacion_ref_anyo: number | null;
  /** Tiene serie de población publicada (`MEDIDA_POBLACION_PROPIA` en su nivel): entonces no vale `poblacion_ref`. */
  con_serie: boolean;
};

/** Lo que acota una petición de asentamientos (ver `getAsentamientos`). */
export interface AsentamientosScope {
  /** Encuadre [oeste, sur, este, norte] en grados. */
  bbox: [number, number, number, number];
  /** Zoom entero del mapa: se sirven los de `rango <= zoom`. */
  zoom: number;
  /** Fecha completa (`fechaDeAsOf`) o `null` = hoy. */
  fecha: string | null;
  /** Tope de puntos; si hay más, la respuesta lo dice en `meta.truncado`. */
  limite: number;
  /** Idioma preferido para el nombre vigente y la etiqueta de la clase; ausente = español. */
  lang?: LangNombres;
  /**
   * La cartografía que pinta el mapa (`geo.cartografia.id`): en ella se buscan los contenedores de
   * cada punto. Ausente o desconocida = la de defecto.
   */
  cartografia?: string | null;
}

/**
 * Asentamientos dibujables de un encuadre, como puntos (`geo.asentamiento_mapa`, 110).
 *
 * Tres filtros, los tres sobre índice: el encuadre (GiST de `geom`), el zoom
 * (`rango <= zoom`: una aldea no aparece mirando el continente) y la fecha (GiST de
 * `vigencia`: lo que existía ese día; los que no tienen fecha de fundación, solo desde
 * `ANIO_DESDE_SIN_FECHA`). Se ordenan por importancia y se corta en
 * `limite`, de modo que si algo sobra, sobran los pequeños y no un trozo del mapa.
 *
 * El NOMBRE es el vigente en la fecha (`geo.entidad_nombre`) si hay alguno, y si no el
 * de la entidad; uno con época gana a uno de siempre: Estambul se rotula Constantinopla
 * en 1200 sin que la app lo sepa. Entre dos de la misma época manda la fuente con más
 * autoridad para el nombre (`raw.fuente_autoridad`, aspecto `nombre`; sin fila, detrás).
 *
 * Los CONTENEDORES de cada punto (fase 6, H10) son las unidades que lo contienen en la cartografía
 * pintada (`geo.contenedores_de`), por su clave (`id:N`), de la más honda a la raíz: con ellas el
 * punto hereda el color del territorio más pequeño que el mapa pinte (`candidatosDeColor`), sin que
 * la app sepa de qué nivel es cada una. Un punto sin contenedores en esa cartografía (una con fecha,
 * que no declara jerarquía) los toma de la de defecto: lo que hacía hasta ahora.
 * Uno que no coloca ninguna (Kosovo, hoy) los toma de las columnas a mano de la matview, como antes
 * (ver `a_mano` en la consulta: se quita cuando Kosovo esté en los niveles).
 *
 * La CLASE llega con su etiqueta en el idioma pedido (`geo.clase_asentamiento` y su traducción).
 *
 * La POBLACIÓN de la serie NO sale de aquí (fase 4, D13b, IND-32): es un dato como los demás, la serie
 * de población publicada en el nivel de los asentamientos, y el punto la pide a `/api/datos`
 * (`useAsentamientos`, con `regla=vigente`). Aquí van lo que la casa (`entidad`), si el punto tiene
 * serie (`con_serie`) y, para el que no la tiene, la única cifra de su fuente (`poblacion_ref`) con su
 * año si lo sabe. El ORDEN y el `rango` siguen con `poblacion_ref`: un punto no cambia de zoom con
 * el año.
 *
 * `clave` es la referencia canónica del asentamiento (`ine_entidad_poblacion:…`,
 * `wikidata:Q…`, `pleiades:…`, `ohm_node:…`) y no un código INE: se llama así porque
 * es la clave con que el mapa identifica una feature, la misma propiedad que usan los
 * polígonos.
 */
export async function getAsentamientos(scope: AsentamientosScope): Promise<PuntosFC<PropsPuntoServido>> {
  const lang = scope.lang;
  const [o, s, e, n] = scope.bbox;
  const fecha = scope.fecha ? fechaPostgres(scope.fecha) : null;
  const desdeSinFecha = `${ANIO_DESDE_SIN_FECHA}-01-01`;
  const cartografia = scope.cartografia ?? null;
  // Un plan para cada petición, con su encuadre y su fecha (`force_custom_plan`), nunca el genérico de
  // la sentencia preparada. postgres.js prepara la consulta y, desde la sexta ejecución en una conexión,
  // Postgres puede quedarse con un plan genérico que no conoce el encuadre (estima una fila): en el
  // servidor real, el sexto encuadre grande seguido agotaba el statement_timeout (60 s, un 500) y los
  // siguientes tardaban 20 s. Medido en el PC (D13b, ronda 1).
  const [row] = await sql.begin(async (tx) => {
    await tx`SET LOCAL plan_cache_mode = force_custom_plan`;
    return tx<[{ features: PuntosFC<PropsPuntoServido>["features"]; total: number }]>`
    WITH f AS (SELECT COALESCE(${fecha}::text::date, current_date) AS d),
    sel AS (
      SELECT a.*
        FROM geo.asentamiento_mapa a, f
       WHERE a.geom && ST_MakeEnvelope(${o}, ${s}, ${e}, ${n}, 4326)
         AND a.rango <= ${scope.zoom}
         AND a.vigencia @> f.d
         -- Sin fecha de fundación casarían con cualquier año (ANIO_DESDE_SIN_FECHA).
         AND (a.inicio_conocido OR f.d >= ${desdeSinFecha}::date)
       ORDER BY a.rango, a.poblacion_ref DESC NULLS LAST, a.entidad_id
       LIMIT ${scope.limite + 1}
    ),
    numeradas AS (
      SELECT sel.*,
             row_number() OVER (ORDER BY rango, poblacion_ref DESC NULLS LAST, entidad_id) AS i
        FROM sel
    ),
    -- La cartografía pintada (la pedida, si existe y coloca unidades en niveles: una con fecha no
    -- declara jerarquía) y la de defecto, donde caen los puntos que la pintada no sabe colocar.
    carto AS MATERIALIZED (
      SELECT d.id AS defecto, COALESCE(p.id, d.id) AS pintada
        FROM (SELECT c.id FROM geo.cartografia c WHERE c.defecto ORDER BY c.orden, c.id LIMIT 1) d
        LEFT JOIN geo.cartografia p ON p.id = ${cartografia}
             AND EXISTS (SELECT 1 FROM geo.ubicacion_nivel u WHERE u.cartografia_id = p.id)
    ),
    -- MATERIALIZED: cada llamada se hace UNA vez para todos los puntos servidos, no por punto (con el
    -- plan genérico de la sentencia preparada, una CTE en línea se volvía a evaluar en un bucle).
    en_pintada AS MATERIALIZED (
      SELECT c.entidad_id, c.profundidad, c.clave
        FROM f, carto,
             geo.contenedores_de((SELECT array_agg(x.entidad_id) FROM numeradas x WHERE x.i <= ${scope.limite}),
                                 carto.pintada, f.d) c
    ),
    en_defecto AS MATERIALIZED (
      SELECT c.entidad_id, c.profundidad, c.clave
        FROM f, carto,
             geo.contenedores_de((SELECT array_agg(x.entidad_id) FROM numeradas x
                                   WHERE x.i <= ${scope.limite}
                                     AND NOT EXISTS (SELECT 1 FROM en_pintada p WHERE p.entidad_id = x.entidad_id)),
                                 carto.defecto, f.d) c
       WHERE carto.pintada <> carto.defecto
    ),
    contenedores AS (
      -- De la más honda a la raíz: el orden en que el punto busca su color.
      SELECT c.entidad_id, jsonb_agg(c.clave ORDER BY c.profundidad DESC) AS claves
        FROM (SELECT * FROM en_pintada UNION ALL SELECT * FROM en_defecto) c
       GROUP BY c.entidad_id
    ),
    -- CONSERVAR (fase 6, H10, devolución): un punto que ninguna cartografía coloca (hoy, los de Kosovo:
    -- no está dado de alta como país de hoy, así que sus unidades no están en los niveles) toma sus
    -- contenedores de las columnas a mano de la matview, convertidas a su clave, como hasta H10: así
    -- no pierde el color que hereda en OpenHistoricalMap. Solo sin ningún contenedor de la función.
    -- Se quita cuando Kosovo exista como país de hoy y se refresquen los niveles (entonces
    -- geo.contenedores_de lo coloca y esta rama no casa con ningún punto).
    a_mano AS (
      SELECT x.entidad_id, jsonb_agg(x.clave ORDER BY x.orden) AS claves
        FROM (SELECT a.entidad_id, c.orden, 'id:' || geo.ubicacion_de(c.token, f.d) AS clave
                FROM numeradas a CROSS JOIN f
                CROSS JOIN LATERAL (VALUES (1, 'municipio:' || a.a_municipio), (2, 'provincia:' || a.a_provincia),
                                           (3, 'ccaa:' || a.a_ccaa), (4, 'pais:' || a.a_pais)) c(orden, token)
               WHERE a.i <= ${scope.limite} AND c.token IS NOT NULL
                 AND NOT EXISTS (SELECT 1 FROM contenedores k WHERE k.entidad_id = a.entidad_id)) x
       WHERE x.clave IS NOT NULL
       GROUP BY x.entidad_id
    )
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'type', 'Feature',
             'id', a.codigo,
             'properties', jsonb_build_object(
               'clave', a.codigo,
               'nombre', COALESCE(nom.nombre, a.nombre),
               'clase', a.clase,
               'clase_etiqueta', ${lang === "en" ? sql`COALESCE(tr.texto, k.etiqueta)` : sql`k.etiqueta`},
               'entidad', a.entidad_id,
               'poblacion_ref', a.poblacion_ref,
               'poblacion_ref_anyo', asen.poblacion_anyo,
               'con_serie', serie.hay,
               'rango', a.rango,
               'contenedores', COALESCE(con.claves, man.claves, '[]'::jsonb),
               'vigencia_desde', lower(a.vigencia)::text,
               'vigencia_hasta', upper(a.vigencia)::text,
               'precision', a.certeza,
               'sin_fecha', NOT a.inicio_conocido,
               'fuentes', to_jsonb(a.fuentes)
             ),
             'geometry', ST_AsGeoJSON(a.geom, 5)::jsonb
           ) ORDER BY a.i) FILTER (WHERE a.i <= ${scope.limite}), '[]'::jsonb) AS features,
           count(*)::int AS total
      FROM numeradas a
      CROSS JOIN f
      LEFT JOIN contenedores con ON con.entidad_id = a.entidad_id
      LEFT JOIN a_mano man ON man.entidad_id = a.entidad_id
      LEFT JOIN geo.clase_asentamiento k ON k.clave = a.clase
      ${lang === "en"
        ? sql`LEFT JOIN meta.traduccion tr ON tr.ambito = 'clase_asentamiento' AND tr.clave = a.clase
                                         AND tr.campo = 'etiqueta' AND tr.idioma = ${lang}`
        : sql``}
      LEFT JOIN LATERAL (
        SELECT en.nombre FROM geo.entidad_nombre en
          LEFT JOIN raw.fuente_autoridad fa ON fa.aspecto = 'nombre' AND fa.source_id = en.fuente_id
         WHERE en.entidad_id = a.entidad_id AND en.vigencia @> f.d
         -- Un nombre con época manda sobre uno de siempre: en 1200 es Constantinopla,
         -- aunque la etiqueta en español de Wikidata diga Estambul.
         ORDER BY (lower_inf(en.vigencia) AND upper_inf(en.vigencia)),
                  ${lang === "en"
                    ? sql`(en.lang = 'en') DESC NULLS LAST, (en.lang = 'es') DESC NULLS LAST`
                    : sql`(en.lang = 'es') DESC NULLS LAST, (en.lang = 'en') DESC NULLS LAST`},
                  -- Dos nombres de la misma época (OHM fecha «Estambul» del 900 al 1930,
                  -- a la vez que «Constantinopla»): manda la fuente con más autoridad.
                  fa.orden NULLS LAST,
                  -- Y el de la propia entidad: tras fundir un lugar, «Ciudad de Madrid»
                  -- queda como alias de Madrid y no debe rotularla.
                  (en.nombre = a.nombre) DESC,
                  en.primario DESC, en.nombre
         LIMIT 1
      ) nom ON true
      LEFT JOIN geo.asentamiento asen ON asen.entidad_id = a.entidad_id
      CROSS JOIN LATERAL (
        -- ¿Tiene serie publicada? (Lo que lee /api/datos: observaciones con valor de la medida en su
        -- nivel.) Primero las observaciones de la entidad por su índice (unas pocas o ninguna) y
        -- luego su serie por la clave: el OFFSET 0 impide que el planificador empiece por las series
        -- de la medida o cruce con el índice por nivel (medido en el PC con 4.001 puntos: 24 ms así;
        -- 0,65 s cruzando por nivel y 55 s empezando por las series; la consulta de antes, 0,15 s).
        SELECT EXISTS (
          SELECT 1
            FROM (SELECT o.serie_id, o.nivel FROM indicadores.observacion o
                   WHERE o.entidad_id = a.entidad_id AND o.valor IS NOT NULL OFFSET 0) o
            JOIN indicadores.fuente_serie fs ON fs.id = o.serie_id
           WHERE o.nivel = ${NIVEL_DATO_PUNTOS} AND fs.indicador = ${MEDIDA_POBLACION_PROPIA.indicador}
             AND ${condExpresion(sql`fs.dimensiones`, MEDIDA_POBLACION_PROPIA.dimensiones, MEDIDA_POBLACION_PROPIA.indicador)}
        ) AS hay
      ) serie
  `;
  });
  return {
    type: "FeatureCollection",
    features: row.features,
    meta: { truncado: row.total > scope.limite, limite: scope.limite },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Vistas guardadas de análisis (queries y grupos) — schema analysis (migración 014)

const SAVED_VIEW_COLS = sql`
  id, kind, label, payload, created_at::text AS created_at, updated_at::text AS updated_at
`;

export async function listSavedViews(kind?: SavedViewKind): Promise<SavedView[]> {
  return sql<SavedView[]>`
    SELECT ${SAVED_VIEW_COLS}
    FROM analysis.saved_view
    WHERE deleted_at IS NULL ${kind ? sql`AND kind = ${kind}` : sql``}
    ORDER BY updated_at DESC
  `;
}

export async function createSavedView(
  kind: SavedViewKind,
  label: string,
  payload: unknown,
): Promise<SavedView> {
  const [row] = await sql<SavedView[]>`
    INSERT INTO analysis.saved_view (kind, label, payload)
    VALUES (${kind}, ${label}, ${sql.json(payload as never)})
    RETURNING ${SAVED_VIEW_COLS}
  `;
  return row;
}

export async function updateSavedView(
  id: string,
  label: string,
  payload: unknown,
): Promise<SavedView | null> {
  const [row] = await sql<SavedView[]>`
    UPDATE analysis.saved_view
    SET label = ${label}, payload = ${sql.json(payload as never)}, updated_at = now()
    WHERE id = ${id} AND deleted_at IS NULL
    RETURNING ${SAVED_VIEW_COLS}
  `;
  return row ?? null;
}

export async function deleteSavedView(id: string): Promise<boolean> {
  const res = await sql`
    UPDATE analysis.saved_view SET deleted_at = now()
    WHERE id = ${id} AND deleted_at IS NULL
  `;
  return res.count > 0;
}

// ─────────────────────────────────────────────────────────────────────────────
// Escenarios-workspace (analysis.escenario + escenario_version, migraciones
// 032-033): cabecera mutable + versiones inmutables numeradas. El payload es el
// snapshot autocontenido del workspace (WorkspacePayload, schema versionado).

const ESCENARIO_COLS = sql`
  id, nombre, tipo, descripcion, version_actual,
  created_at::text AS created_at, updated_at::text AS updated_at
`;

/**
 * Las filas vivas de un tipo (`analysis.escenario.tipo`, migración 165): los escenarios de la
 * sección Escenarios o las vistas guardadas del menú de vistas (índice parcial
 * `ix_escenario_tipo`, de la misma migración).
 */
export async function listEscenarios(tipo: TipoEscenario): Promise<EscenarioResumen[]> {
  return sql<EscenarioResumen[]>`
    SELECT ${ESCENARIO_COLS}
    FROM analysis.escenario
    WHERE deleted_at IS NULL AND tipo = ${tipo}
    ORDER BY updated_at DESC
  `;
}

/** Crea un escenario (o una vista, según `tipo`) con su versión 1 en una transacción. */
export async function createEscenario(
  nombre: string,
  descripcion: string | null,
  payload: unknown,
  tipo: TipoEscenario,
): Promise<EscenarioResumen> {
  return sql.begin(async (tx) => {
    const [row] = await tx<EscenarioResumen[]>`
      INSERT INTO analysis.escenario (nombre, descripcion, tipo)
      VALUES (${nombre}, ${descripcion}, ${tipo})
      RETURNING ${ESCENARIO_COLS}
    `;
    await tx`
      INSERT INTO analysis.escenario_version (escenario_id, numero, payload)
      VALUES (${row.id}, 1, ${tx.json(payload as never)})
    `;
    return row;
  });
}

/** Cabecera + payload de la versión `numero` (o la actual si se omite). */
export async function getEscenario(
  id: string,
  numero?: number,
): Promise<EscenarioConPayload | null> {
  const [row] = await sql<EscenarioConPayload[]>`
    SELECT e.id, e.nombre, e.tipo, e.descripcion, e.version_actual,
           e.created_at::text AS created_at, e.updated_at::text AS updated_at,
           v.numero, v.payload
    FROM analysis.escenario e
    JOIN analysis.escenario_version v
      ON v.escenario_id = e.id
     AND v.numero = ${numero ?? sql`e.version_actual`}
    WHERE e.id = ${id} AND e.deleted_at IS NULL
  `;
  return row ?? null;
}

/**
 * Guarda un snapshot nuevo como siguiente versión. El UPDATE de la cabecera va
 * primero: su row-lock serializa guardados concurrentes sobre el mismo escenario.
 */
export async function addEscenarioVersion(
  id: string,
  payload: unknown,
): Promise<number | null> {
  return sql.begin(async (tx) => {
    const [head] = await tx<{ version_actual: number }[]>`
      UPDATE analysis.escenario
      SET version_actual = version_actual + 1, updated_at = now()
      WHERE id = ${id} AND deleted_at IS NULL
      RETURNING version_actual
    `;
    if (!head) return null;
    await tx`
      INSERT INTO analysis.escenario_version (escenario_id, numero, payload)
      VALUES (${id}, ${head.version_actual}, ${tx.json(payload as never)})
    `;
    return head.version_actual;
  });
}

export async function updateEscenario(
  id: string,
  patch: { nombre?: string; descripcion?: string | null },
): Promise<EscenarioResumen | null> {
  const [row] = await sql<EscenarioResumen[]>`
    UPDATE analysis.escenario
    SET nombre = COALESCE(${patch.nombre ?? null}, nombre),
        descripcion = ${patch.descripcion !== undefined ? patch.descripcion : sql`descripcion`},
        updated_at = now()
    WHERE id = ${id} AND deleted_at IS NULL
    RETURNING ${ESCENARIO_COLS}
  `;
  return row ?? null;
}

export async function deleteEscenario(id: string): Promise<boolean> {
  const res = await sql`
    UPDATE analysis.escenario SET deleted_at = now()
    WHERE id = ${id} AND deleted_at IS NULL
  `;
  return res.count > 0;
}

export async function listEscenarioVersiones(id: string): Promise<EscenarioVersionInfo[]> {
  return sql<EscenarioVersionInfo[]>`
    SELECT v.numero, v.created_at::text AS created_at
    FROM analysis.escenario_version v
    JOIN analysis.escenario e ON e.id = v.escenario_id AND e.deleted_at IS NULL
    WHERE v.escenario_id = ${id}
    ORDER BY v.numero DESC
  `;
}

// ─────────────────────────────────────────────────────────────────────────────
// Indicadores socioeconómicos (esquema `indicadores`) — dato por ubicación.
//
// El esquema usa el nivel 'nacional'; el resto de la app usa la clave 'nacion' del
// catálogo geo.nivel. Mapeamos en la frontera de esta capa. El territorio se
// reparte entre series; una VARIANTE = una combinación de metadata no territorial
// (filtro de containment `@>`).

const NIVEL_WEB_A_IND: Record<string, string> = { nacion: "nacional" };
const NIVEL_IND_A_WEB: Record<string, string> = { nacional: "nacion" };
const nivelAInd = (n: string) => NIVEL_WEB_A_IND[n] ?? n;

/**
 * Añade los periodos de un nivel a su entrada (o la crea), sin repetir el nivel. Ordena con el año que
 * da la BD a cada etiqueta (`anioDe`, del primer día del periodo) y, a igual año, por la etiqueta: el
 * orden de siempre, sin leer el texto (fase 4, D11b).
 */
function fundirNivel(
  niveles: IndicadorNivel[],
  nivel: string,
  periodos: string[],
  anioDe: ReadonlyMap<string, number>,
): void {
  const ya = niveles.find((n) => n.nivel === nivel);
  if (!ya) niveles.push({ nivel, periodos });
  else ya.periodos = ordenarConAnio([...ya.periodos, ...periodos].map((periodo) => ({ periodo, anio: anioDe.get(periodo) ?? null })));
}

/** El año de cada periodo de una lista del catálogo, en tramos (`IndicadorNivel.anios`). */
function conAnios(n: IndicadorNivel, anioDe: ReadonlyMap<string, number>): void {
  n.anios = tramosDeAnios(n.periodos.map((p) => anioDe.get(p) ?? null));
}
const nivelAWeb = (n: string) => NIVEL_IND_A_WEB[n] ?? n;

/** Tokens de metadata que indican el agregado "total" (para elegir variante por defecto). */
const TOTAL_TOKENS = ["total", "ambos sexos", "total habitantes", "personas", "dato base"];
/**
 * Cuánto se parece una variante al agregado "total": fracción de sus valores que son
 * un token total. `esTotal` es todo-o-nada y se queda corto cuando una de las claves
 * describe la MAGNITUD y no un desglose — la tasa de paro EPA lleva
 * `"Tipo de dato": "Tasa de paro de la población"`, que nunca será un token total, y
 * eso hacía que ninguna variante contase como total y se escogiese una cualquiera
 * (salía el paro del grupo de 16 a 19 años como si fuera el nacional). Puntuar por
 * fracción deja arriba la variante realmente agregada
 * (`"Totales de edad": "Total"`) sin cambiar los indicadores donde `esTotal` ya
 * acertaba: si todos los valores son totales, la puntuación es 1.
 */
/**
 * Valores que, sin ser «total», señalan la variante agregada de una tabla del INE
 * al elegir la variante POR DEFECTO. Solo cuentan para puntuar; los rótulos los
 * siguen mostrando. Sin ellos el IPC (grupo ECOICOP × índice/tasa) caía en
 * «Actividades recreativas · Variación anual» —un empate a cero resuelto por
 * orden alfabético— bajo un indicador que se rotula como índice.
 */
const DEFECTO_TOKENS = [...TOTAL_TOKENS, "índice general", "índice"];

function puntuacionTotal(md: Record<string, string>): number {
  const vals = Object.values(md);
  if (vals.length === 0) return 1;
  const n = vals.filter((v) => DEFECTO_TOKENS.includes(v.trim().toLowerCase())).length;
  return n / vals.length;
}

/** Clave estable de una variante: JSON con claves ordenadas. */
/** Clave estable de una expresión: JSON con las claves ordenadas. */
function claveExpresion(dims: Record<string, string> | null | undefined): string {
  const d = dims ?? {};
  const ks = Object.keys(d).sort();
  return ks.length === 0 ? "" : JSON.stringify(Object.fromEntries(ks.map((k) => [k, d[k]])));
}

/**
 * Condición SQL de «la serie tiene esta expresión» sobre la columna `col`.
 *
 * Es `col @> pedido` MÁS los ejes que no se pueden dejar al comodín (ver
 * `AUSENCIA_DIMENSION`): sin pedir `sexo`, solo casan las series sin esa clave.
 * Todas las consultas filtran por aquí; un `@>` suelto volvería a mezclar la serie
 * de mujeres con la de ambos sexos en cuanto compartieran fuente.
 *
 * Y cada eje que la petición NO nombra toma el valor de la expresión por defecto
 * del indicador (`indicador.expresion_defecto`, migración 097). Sin esto, `pib` o
 * `poblacion` a secas casaban con todas sus expresiones y el `DISTINCT ON … ORDER
 * BY fs.id` elegía, país a país, la serie más antigua: personas en uno, hab./km² en
 * el de al lado. Se resuelve en SQL para que lo hereden todas las consultas sin un
 * viaje más a la BD.
 */
function condDimensiones(
  col: ReturnType<typeof sql>,
  dims: Record<string, string> | null | undefined,
  indicador: string,
) {
  const { contiene: cont, ausentes } = separarDimensiones(dims);
  let frag = sql`${col} @> ${sql.json(cont as never)}`;
  for (const eje of ausentes) frag = sql`${frag} AND (${col} ->> ${eje}) IS NULL`;
  // Se mira la petición CRUDA, no `cont`: un eje pedido como ausencia (sexo=total)
  // también está nombrado y no lo pisa el defecto.
  const pedido = sql.json((dims ?? {}) as never);
  frag = sql`${frag} AND NOT EXISTS (
    SELECT 1 FROM indicadores.indicador i, jsonb_each_text(i.expresion_defecto) d
     WHERE i.codigo = ${indicador}
       AND NOT (${pedido}::jsonb ? d.key)
       AND (${col} ->> d.key) IS DISTINCT FROM d.value)`;
  return frag;
}

/**
 * El vocabulario de dimensiones (`indicadores.dimension` + `dimension_valor`): de él
 * salen TODOS los textos de una expresión, en el servidor (rótulos del catálogo) y en
 * el cliente (el selector por ejes). Son ~70 filas; viaja con el catálogo.
 *
 * `ausencia_abrev` llega con la migración 145 del repo de ingesta. Se lee por
 * `to_jsonb(d)` para que una BD anterior no rompa: cae a `ausencia`, el texto largo.
 * Una BD sin vocabulario (anterior a la 084) devuelve `[]` y los rótulos salen con los
 * valores crudos.
 *
 * Los ejes de un dominio (fase 5: la migración 180 trae los electorales —jurisdicción, vuelta,
 * tier, partido, candidatura—) no son del vocabulario del núcleo y se quedan fuera: los que
 * tengan `dominio` (columna que la 180 añade también a `dimension`). Se lee por `to_jsonb(d)`,
 * que da `NULL` sin la columna: la misma consulta vale antes y después de la 180.
 */
export async function getVocabularioDimensiones(): Promise<VocabularioDimensiones> {
  return sql<VocabularioDimensiones>`
    SELECT d.clave,
           d.nombre,
           COALESCE(NULLIF(btrim(to_jsonb(d) ->> 'ausencia_abrev'), ''), d.ausencia) AS ausencia,
           d.orden::int AS orden,
           COALESCE(
             (SELECT json_agg(json_build_object(
                       'valor', v.valor, 'nombre', v.nombre, 'abrev', v.abrev, 'orden', v.orden
                     ) ORDER BY v.orden, v.valor)
                FROM indicadores.dimension_valor v
               WHERE v.dimension = d.clave),
             '[]'::json) AS valores
      FROM indicadores.dimension d
     WHERE to_jsonb(d) ->> 'dominio' IS NULL
     ORDER BY d.orden, d.clave
  `.then((filas) => [...filas], () => []);
}

/**
 * Cuánto se parece una expresión a la que alguien espera al pedir el dato «a
 * secas»: el total, a tipo de cambio de mercado y a precios corrientes. Solo
 * ordena el selector; no decide qué se sirve.
 */
function puntuacionCanonica(dims: Record<string, string> | null | undefined): number {
  const d = dims ?? {};
  let n = 0;
  // Ambos sexos antes que cualquier desglose: pesa más que todos los demás ejes
  // juntos, para que «Mujeres» nunca sea la expresión por defecto (migración 093).
  if (!d.sexo) n += 16;
  // Igual con los tramos: la población de todas las edades y zonas antes que una cuota.
  if (!d.grupo_edad && !d.zona) n += 16;
  // Y la estadística oficial antes que la estimación histórica (migración 138).
  if (!d.metodo) n += 16;
  // Y las fronteras actuales (lo publicado) antes que un reparto a las de la época
  // (migración 143): la serie repartida es una derivación, no el dato de la fuente.
  if (!d.referencia) n += 8;
  // Y la frecuencia principal antes que cualquier secundaria (migración 094).
  if (!d.frecuencia) n += 32;
  if (d.normalizacion === "total" || !d.normalizacion) n += 8;
  if (d.conversion === "mercado") n += 4;
  else if (d.conversion === "ninguna") n += 1;
  if (d.precios === "corrientes" || !d.precios) n += 2;
  return n;
}

function claveVariante(md: Record<string, string>): string {
  return JSON.stringify(md, Object.keys(md).sort());
}

/** Etiqueta legible de una variante (valores de metadata, sin las claves). */
function labelVariante(md: Record<string, string>): string {
  const vals = Object.keys(md)
    .sort()
    .map((k) => md[k])
    .filter((v) => !TOTAL_TOKENS.includes(v.trim().toLowerCase()));
  return vals.length > 0 ? vals.join(" · ") : "Total";
}

/** Recorte del catálogo. Sin opciones = el catálogo entero. */
export interface OpcionesCatalogo {
  /** Un solo indicador: es lo que necesita un enlace frío para rotular su vista. */
  indicador?: string;
  /** Solo los indicadores con datos a este nivel. */
  nivel?: string;
}

/**
 * Catálogo de indicadores disponibles con datos, sus variantes (combinaciones de
 * metadata) y, por variante, los niveles/periodos cubiertos. Para el picker.
 *
 * **Lee de vistas materializadas, no de `observacion`.** Hasta la migración 050 de
 * `datamaps-ingest` estas dos consultas recorrían enteras las 2,88 M de observaciones
 * —cada una la suya— y ordenaban 2,7 M de filas por siete columnas, una de ellas
 * `metadata` (jsonb, ancha y cara de comparar), para deducir 162 filas de catálogo.
 * Costaba ~16 s de SQL puro y crecía linealmente con la ingesta: 762k observaciones
 * eran ~4 s, 2,83 M eran ~16 s. Es decir, cada fuente nueva empeoraba la portada, y eso
 * hacía de esta consulta el techo real de la ingesta.
 *
 * El catálogo cambia cuando se PUBLICA una fuente, no cuando alguien lo mira, así que
 * ahora lo mantiene la ingesta (`indicadores.refrescar_catalogo()`, unas pocas veces al
 * día) y aquí solo se lee.
 *
 * Lo que NO está materializado se junta en vivo, a propósito: el nombre del indicador,
 * el de la fuente y el dataset con su edición vigente son tablas de decenas de filas, y
 * así renombrar un indicador o marcar otra edición como vigente se ve al instante, sin
 * refrescar nada. Solo publicar datos nuevos exige refresco.
 *
 * Con `opts.indicador` devuelve la ficha de uno solo, con exactamente la misma forma:
 * es el camino que usa un enlace compartido, que sabe qué dato quiere y no tiene por
 * qué pedir el catálogo entero.
 */
export async function getIndicadoresDisponibles(
  opts: OpcionesCatalogo = {},
  vocabularioDado?: VocabularioDimensiones,
): Promise<IndicadorDisponible[]> {
  // Los rótulos de las expresiones salen del vocabulario de la BD
  // (`lib/core/rotuloExpresion.ts`). Quien ya lo tiene (la ruta, que también lo
  // devuelve) lo pasa y se ahorra la consulta.
  const pVocabulario = vocabularioDado ? Promise.resolve(vocabularioDado) : getVocabularioDimensiones();
  // El filtro se empuja a las DOS consultas: si solo se filtrara la de variantes, la de
  // fuentes seguiría recorriendo su tabla entera y no se ganaría nada.
  const filtroInd = opts.indicador ? sql`AND cv.indicador = ${opts.indicador}` : sql``;
  const filtroIndFs = opts.indicador ? sql`AND fs.indicador = ${opts.indicador}` : sql``;
  // La clave llega en el vocabulario de la web (`nacion`) y el catálogo guarda el de
  // los indicadores (`nacional`): sin traducir, `nivel=nacion` devolvía un catálogo vacío.
  const nivelInd = opts.nivel ? nivelAInd(opts.nivel) : null;
  const filtroNivel = nivelInd ? sql`AND cv.nivel = ${nivelInd}` : sql``;
  const filtroNivelSerie = nivelInd ? sql`AND csn.nivel = ${nivelInd}` : sql``;

  const pVariantes = sql<
    {
      codigo: string; nombre: string; unidad: string | null;
      expresion_defecto: Record<string, string | null> | null;
      metadata: Record<string, string>; dimensiones: Record<string, string>;
      unidad_serie: string | null; nivel: string; periodos: string[];
    }[]
  >`
    -- El array de periodos llega YA ORDENADO POR AÑO desde la vista materializada, y NO
    -- alfabéticamente por la etiqueta, que es texto: con años de menos de cuatro cifras
    -- —el Maddison Project empieza en el año 1— el orden alfabético intercala '1',
    -- '10', '100', '1000'… y deja '999' como último. Quien lee este array entiende que
    -- el último elemento es el periodo más reciente (el Gestor de datos lo usa así), de
    -- modo que ordenarlo mal no es un detalle estético. El orden vive DENTRO del array
    -- almacenado, así que aquí no hay ningún ORDER BY que se pueda olvidar.
    SELECT i.codigo,
           i.nombre,
           NULLIF(i.unidad_defecto, '') AS unidad,
           i.expresion_defecto,
           cv.metadata,
           cv.dimensiones,
           -- La unidad DE LA SERIE, no la de defecto del indicador. Con un solo
           -- pib en cuatro monedas, unidad_defecto no puede ser cierta: cada
           -- expresion tiene la suya, y es la que hay que rotular.
           (SELECT max(fs.unidad) FROM indicadores.fuente_serie fs
             WHERE fs.indicador = cv.indicador AND fs.dimensiones = cv.dimensiones
               AND NULLIF(btrim(fs.unidad), '') IS NOT NULL) AS unidad_serie,
           cv.nivel,
           cv.periodos
    FROM indicadores.catalogo_variante cv
    JOIN indicadores.indicador i ON i.codigo = cv.indicador
    WHERE true ${filtroInd} ${filtroNivel}
    -- OJO (fase 4, D3): solo por el código. En cada (variante, nivel) entra abajo la PRIMERA fila que
    -- llega, que es la de una expresión cualquiera: depende del orden físico de la vista y del plan que
    -- elija Postgres (hoy, la población por países: la de la densidad, 63 periodos, o la de Maddison,
    -- 208). Esa lista (variantes[].niveles[].periodos) la leen Series
    -- (periodosDe: el final de su ventana cuando no hay dato.periodo) y el Gestor (el «Automático»).
    -- Se arregla en el paso de Series y periodos tipados (leer la lista de la expresión,
    -- expresiones[].niveles, y anclar la ventana al año servido), con el dueño decidiendo el año por
    -- defecto; hasta entonces no se toca: lo que se ve hoy no cambia.
    ORDER BY i.codigo
  `;

  // Fuentes (proveedores) que proveen cada indicador, con su nombre legible y los
  // niveles que cubren. Solo cuentan series con datos: eso es justo lo que contiene
  // `catalogo_serie_nivel`, que sustituye al recorrido de `observacion` (y a los 339 MB
  // de temporales que la ordenación derramaba a disco para deducir 62.870 parejas).
  const pFuentes = sql<
    ({
      codigo: string; source_id: string; nombre: string | null; niveles: string[]; unidades: string[];
      dataset: string | null; dataset_nombre: string | null; vintage: string | null;
      vintage_estado: string | null; vigente_desde: string | null;
    } & FlagsRow)[]
  >`
    SELECT fs.indicador AS codigo,
           fs.source_id,
           rs.name AS nombre,
           dv.dataset, d.nombre AS dataset_nombre, dv.vintage,
           dv.estado AS vintage_estado, dv.vigente_desde,
           array_agg(DISTINCT csn.nivel ORDER BY csn.nivel) AS niveles,
           array_agg(DISTINCT fs.unidad) FILTER (WHERE NULLIF(btrim(fs.unidad), '') IS NOT NULL) AS unidades,
           ${FLAGS_AGREGADOS}
    FROM indicadores.fuente_serie fs
    JOIN indicadores.catalogo_serie_nivel csn ON csn.serie_id = fs.id
    LEFT JOIN raw.raw_sources rs ON rs.source_id = fs.source_id
    LEFT JOIN indicadores.dataset_version dv ON dv.source_id = fs.source_id
    LEFT JOIN indicadores.dataset d ON d.codigo = dv.dataset
    WHERE true ${filtroIndFs} ${filtroNivelSerie}
    GROUP BY fs.indicador, fs.source_id, rs.name, dv.dataset, d.nombre, dv.vintage,
             dv.estado, dv.vigente_desde, rs.licencia_clasificacion
    ORDER BY fs.indicador, fs.source_id
  `;

  // La UNIDAD de cada expresión de cada fuente: lo único que la cobertura (abajo) no
  // dice y que decide si dos fuentes se pueden combinar (misma expresión, mismo nivel
  // —eso lo da la cobertura— y misma unidad). Aparte de `pFuentes` para no partir sus
  // filas por expresión. La clave se calcula en TypeScript con `claveEfectiva`, no en
  // SQL: así es la misma cadena que en el cliente.
  const pExpresiones = sql<
    { codigo: string; source_id: string; dimensiones: Record<string, string> | null; unidades: string[] | null }[]
  >`
    SELECT fs.indicador AS codigo,
           fs.source_id,
           fs.dimensiones,
           array_agg(DISTINCT fs.unidad) FILTER (WHERE NULLIF(btrim(fs.unidad), '') IS NOT NULL) AS unidades
    FROM indicadores.fuente_serie fs
    JOIN indicadores.catalogo_serie_nivel csn ON csn.serie_id = fs.id
    WHERE true ${filtroIndFs} ${filtroNivelSerie}
    GROUP BY fs.indicador, fs.source_id, fs.dimensiones
    ORDER BY fs.indicador, fs.source_id, fs.dimensiones::text
  `;

  // Cobertura temporal de cada edición (migración 106): qué años tiene cada fuente
  // en cada celda. Es lo que la línea temporal pinta bajo el eje. Como el resto del
  // catálogo, sale de una vista materializada; el dataset y su estado se juntan en
  // vivo. Una BD sin la 106 no tiene la matview: se sirve el catálogo sin cobertura
  // en vez de dejar la portada sin indicadores por un adorno de la barra.
  const filtroIndC = opts.indicador ? sql`AND c.indicador = ${opts.indicador}` : sql``;
  // Con la clave ya traducida (`nacion` → `nacional`), como el resto del catálogo: sin
  // traducir, `nivel=nacion` devolvía el catálogo con la cobertura vacía.
  const filtroNivelC = nivelInd ? sql`AND c.nivel = ${nivelInd}` : sql``;
  type CoberturaRow = {
    codigo: string; source_id: string; dataset: string; estado: IndicadorCobertura["estado"];
    nivel: string; metadata: Record<string, string>; dimensiones: Record<string, string>;
    anyos: number[]; orden: number | null;
  };
  // El ORDEN de las ediciones de cada celda es el de la BD (`indicadores.orden_fuentes`, 175): el
  // mismo que sirve el dato (`lib/datos/orden.ts`), una vez por (indicador, nivel, expresión) y sin
  // ámbito (el catálogo no lo tiene). Ya no hay una copia de la política aquí. Las celdas, en un orden
  // TOTAL (la vista no tiene `ORDER BY`: sin él, el orden de `cobertura` cambiaba entre dos peticiones).
  const pCobertura: Promise<CoberturaRow[]> = sql<CoberturaRow[]>`
    WITH celdas AS (
      SELECT DISTINCT c.indicador, c.nivel, c.dimensiones
        FROM indicadores.catalogo_cobertura c
       WHERE true ${filtroIndC} ${filtroNivelC}
    ), orden AS (
      SELECT x.indicador, x.nivel, x.dimensiones, f.source_id, f.orden
        FROM celdas x
        CROSS JOIN LATERAL indicadores.orden_fuentes(x.indicador, x.nivel, x.dimensiones, '{}'::bigint[]) f
    )
    SELECT c.indicador AS codigo, c.source_id, dv.dataset, dv.estado,
           c.nivel, c.metadata, c.dimensiones, c.anyos, o.orden
    FROM indicadores.catalogo_cobertura c
    JOIN indicadores.dataset_version dv ON dv.source_id = c.source_id
    LEFT JOIN orden o ON o.indicador = c.indicador AND o.nivel = c.nivel
                     AND o.dimensiones = c.dimensiones AND o.source_id = c.source_id
    WHERE dv.estado <> 'retirado' ${filtroIndC} ${filtroNivelC}
    ORDER BY c.indicador, c.nivel, c.metadata::text, c.dimensiones::text, o.orden NULLS LAST, c.source_id
  `.then((r) => [...r], () => []);

  // EL AÑO DE CADA ETIQUETA (fase 4, D11b): el del primer día de su periodo (`fechas`, alineada con
  // `periodos`), de las celdas sanas; nada de leer el texto. El año de una etiqueta no depende de la
  // celda (`2024-M06` es de 2024 en cualquier serie), así que basta una lista por etiqueta. Una celda
  // torcida (`fechas` y `periodos` de distinta longitud, o una frecuencia que el contrato no conoce)
  // no aporta años y se avisa en el registro (`celdasTorcidas`).
  const pAnios = sql<{ periodo: string; anio: number }[]>`
    SELECT u.periodo, extract(year FROM u.fecha)::int AS anio
      FROM indicadores.catalogo_cobertura c
     CROSS JOIN LATERAL unnest(c.periodos, c.fechas) AS u(periodo, fecha)
     WHERE cardinality(c.periodos) = cardinality(c.fechas)
       AND c.frecuencia = ANY(${[...FRECUENCIAS]}::text[])
       AND u.fecha IS NOT NULL ${filtroIndC} ${filtroNivelC}
     GROUP BY 1, 2
  `.then((r) => [...r], () => []);
  const pTorcidas = sql<{ codigo: string; nivel: string; source_id: string; frecuencia: string | null; n_periodos: number; n_fechas: number }[]>`
    SELECT c.indicador AS codigo, c.nivel, c.source_id, c.frecuencia,
           cardinality(c.periodos) AS n_periodos, cardinality(c.fechas) AS n_fechas
      FROM indicadores.catalogo_cobertura c
     WHERE (cardinality(c.periodos) IS DISTINCT FROM cardinality(c.fechas)
            OR c.frecuencia IS NULL OR NOT (c.frecuencia = ANY(${[...FRECUENCIAS]}::text[])))
       ${filtroIndC} ${filtroNivelC}
  `.then((r) => [...r], () => []);

  // En paralelo: son independientes, y encadenarlas sumaba sus tiempos sin motivo.
  const [rows, fuenteRows, coberturaRows, expresionRows, vocabulario, aniosRows, torcidas] = await Promise.all([
    pVariantes, pFuentes, pCobertura, pExpresiones, pVocabulario, pAnios, pTorcidas,
  ]);
  for (const t of torcidas) {
    console.error(
      `[catálogo] celda torcida en catalogo_cobertura (${t.codigo}, ${t.nivel}, ${t.source_id}): ` +
        `${t.n_periodos} periodos, ${t.n_fechas} fechas, frecuencia ${t.frecuencia ?? "nula"}; sus periodos van sin año`,
    );
  }
  // Una etiqueta con dos años (no pasa: el año de una etiqueta es el de su texto) se queda con el menor.
  const anioDe = new Map<string, number>();
  for (const r of aniosRows) {
    const ya = anioDe.get(r.periodo);
    if (ya === undefined || r.anio < ya) anioDe.set(r.periodo, r.anio);
  }

  const filasExpresion = new Map<string, { dimensiones: Record<string, string> | null; unidades: string[] | null }[]>();
  for (const r of expresionRows) {
    const k = `${r.codigo}|${r.source_id}`;
    const l = filasExpresion.get(k) ?? [];
    l.push({ dimensiones: r.dimensiones, unidades: r.unidades });
    filasExpresion.set(k, l);
  }

  // El ORDEN de las ediciones de cada celda llega de la consulta (`orden_fuentes`): aquí solo se
  // numera dentro de la celda (0 = la titular).
  const coberturaByCodigo = new Map<string, IndicadorCobertura[]>();
  {
    const celdas = new Map<string, CoberturaRow[]>();
    for (const r of coberturaRows) {
      const k = `${r.codigo}|${r.nivel}|${claveVariante(r.metadata)}|${claveExpresion(r.dimensiones)}`;
      const lista = celdas.get(k) ?? [];
      lista.push(r);
      celdas.set(k, lista);
    }
    // Las celdas por su clave (nivel, variante y expresión): el orden de `cobertura` no depende del
    // de las filas (sus lectores reordenan, pero la misma ficha tiene que dar el mismo cuerpo).
    for (const k of [...celdas.keys()].sort(porTexto)) {
      const lista = celdas.get(k)!;
      const { codigo } = lista[0];
      // El de la consulta, también aquí: una edición sin puesto (la BD no la ordena) va detrás.
      lista.sort((a, b) => (a.orden ?? Number.MAX_SAFE_INTEGER) - (b.orden ?? Number.MAX_SAFE_INTEGER) || porTexto(a.source_id, b.source_id));
      const destino = coberturaByCodigo.get(codigo) ?? [];
      lista.forEach((r, orden) =>
        destino.push({
          sourceId: r.source_id,
          dataset: r.dataset,
          estado: r.estado,
          nivel: nivelAWeb(r.nivel),
          variante: claveVariante(r.metadata),
          expresion: claveExpresion(r.dimensiones),
          rangos: aRangos(r.anyos),
          orden,
        }),
      );
      coberturaByCodigo.set(codigo, destino);
    }
  }

  const fuentesByCodigo = new Map<string, IndicadorDisponible["fuentes"]>();
  for (const r of fuenteRows) {
    const list = fuentesByCodigo.get(r.codigo) ?? [];
    list.push({
      sourceId: r.source_id,
      nombre: r.nombre ?? r.source_id,
      niveles: r.niveles.map(nivelAWeb),
      // La edición: es lo que permite a la interfaz agrupar varios vintages bajo un
      // mismo dataset en vez de listarlos como si fueran proveedores distintos.
      dataset: r.dataset,
      datasetNombre: r.dataset_nombre,
      vintage: r.vintage,
      vintageEstado: (r.vintage_estado as IndicadorFuente["vintageEstado"]) ?? null,
      vigenteDesde: r.vigente_desde,
      // Solo se afirma la unidad cuando la fuente es coherente consigo misma; si
      // publica el indicador en varias, decir una sería escoger arbitrariamente.
      unidad: r.unidades?.length === 1 ? r.unidades[0] : null,
      expresiones: expresionesDeFilas(r.codigo, filasExpresion.get(`${r.codigo}|${r.source_id}`) ?? []),
      licencia: flagsDeFila(r),
    });
    fuentesByCodigo.set(r.codigo, list);
  }

  const byCodigo = new Map<string, IndicadorDisponible>();
  const variantesByKey = new Map<string, IndicadorVariante>();
  const expresionesByKey = new Map<string, IndicadorExpresion>();
  for (const r of rows) {
    let ind = byCodigo.get(r.codigo);
    if (!ind) {
      ind = {
        codigo: r.codigo, nombre: r.nombre, unidad: r.unidad, variantes: [], expresiones: [],
        ...(r.expresion_defecto && Object.keys(r.expresion_defecto).length > 0
          ? { expresionDefecto: r.expresion_defecto }
          : {}),
        fuentes: fuentesByCodigo.get(r.codigo) ?? [],
        cobertura: coberturaByCodigo.get(r.codigo) ?? [],
      };
      byCodigo.set(r.codigo, ind);
    }
    const clave = `${r.codigo}|${claveVariante(r.metadata)}`;
    let v = variantesByKey.get(clave);
    if (!v) {
      v = { clave: claveVariante(r.metadata), label: labelVariante(r.metadata), metadata: r.metadata, niveles: [] };
      variantesByKey.set(clave, v);
      ind.variantes.push(v);
    }
    // Una fila por (variante, EXPRESIÓN, nivel): el mismo nivel llega varias veces a
    // la misma variante. Entra UNA vez —la primera, que es la que ya encontraba quien
    // buscaba el nivel—; apilarlas dejaba 16 «pais» en el PIB. No se funden los
    // periodos: mezclaría los anuales de una expresión con los trimestrales de otra.
    // Los periodos de una expresión concreta están en `expresiones[].niveles`.
    if (!v.niveles.some((n) => n.nivel === nivelAWeb(r.nivel)))
      v.niveles.push({ nivel: nivelAWeb(r.nivel), periodos: r.periodos });

    // Las EXPRESIONES son el otro eje, ortogonal a las variantes: aquellas
    // recortan metadata cruda del proveedor, estas vocabulario controlado.
    const claveE = `${r.codigo}|${claveExpresion(r.dimensiones)}`;
    let e = expresionesByKey.get(claveE);
    if (!e) {
      e = {
        clave: claveExpresion(r.dimensiones),
        label: "", // se rotula abajo, con el vocabulario y viendo todas las del indicador
        dimensiones: r.dimensiones ?? {},
        unidad: r.unidad_serie,
        niveles: [],
      };
      expresionesByKey.set(claveE, e);
      ind.expresiones.push(e);
    }
    // Aquí sí se funden: es la misma expresión vista desde varias variantes.
    fundirNivel(e.niveles, nivelAWeb(r.nivel), r.periodos, anioDe);
  }
  // Variante "total" primero, para que sea el default natural del picker.
  for (const ind of byCodigo.values()) {
    // El año de cada periodo de cada lista, ya fundidas (D11b).
    for (const x of [...ind.variantes, ...ind.expresiones]) for (const n of x.niveles) conAnios(n, anioDe);
    // Rótulos desde el vocabulario: todas las claves, en su orden, y «ambos sexos»
    // solo si el indicador tiene también expresiones por sexo (`rotulosExpresiones`).
    const rotulos = rotulosExpresiones(ind.expresiones.map((e) => e.dimensiones), vocabulario);
    ind.expresiones.forEach((e, i) => { e.label = rotulos[i]; });
    ind.variantes.sort((a, b) => puntuacionTotal(b.metadata) - puntuacionTotal(a.metadata));
    // Y la expresión más canónica primero: total, a tipo de cambio de mercado y a
    // precios corrientes es lo que alguien espera al pedir "el PIB" sin más.
    // Pero la que declara el indicador (`expresion_defecto`) va antes que todas: es
    // la que sirve la API cuando no se nombra ninguna, y el selector tiene que
    // arrancar en la misma.
    const defecto = ind.expresionDefecto;
    const esDefecto = (e: IndicadorExpresion) =>
      defecto && Object.keys(defecto).length > 0 && cumpleDefecto(e.dimensiones, defecto) ? 1 : 0;
    ind.expresiones.sort(
      (a, b) =>
        esDefecto(b) - esDefecto(a) ||
        puntuacionCanonica(b.dimensiones) - puntuacionCanonica(a.dimensiones) ||
        a.clave.localeCompare(b.clave),
    );
  }
  return [...byCodigo.values()];
}

/**
 * LOS NIVELES TERRITORIALES del dato (fase 4, D11a): los niveles del dato que son peldaño de alguna
 * escalera territorial, en el vocabulario del catálogo (el de `cobertura[].nivel`). Viajan con el
 * catálogo (`nivelesTerritoriales`, entero y ficha) para que la cinta de tiempo sepa de qué niveles
 * puede salir la reserva de la cobertura (`escaleraDeLaVista`) con la MISMA respuesta que le trae la
 * ficha, sin esperar a la del mundo de `/api/ubicaciones`. Todo de la BD, sin nombrar ninguno:
 *   · los que sirve alguna cartografía (`geo.nivel_local.nivel_dato`, de todas);
 *   · los que son otro nombre de uno de ellos (`nivel_esquema.alias_de`, 172: las series nacionales);
 *   · y el de la raíz, el mundo como una sola unidad: el ámbito más alto que declara niveles, por su
 *     nivel del dato (el de menor prioridad que lo fija o usa el esquema de alguno de sus códigos
 *     vigentes; la regla de `nivelPorCodigos` de `lib/datos/contexto.ts`).
 * Ordenados y sin repetidos. Vacío en una BD sin `nivel_local` (el cliente cae entonces a la respuesta
 * del mundo).
 */
export async function getNivelesTerritoriales(): Promise<string[]> {
  const filas = await sql<{ nivel: string }[]>`
    WITH locales AS (
      SELECT DISTINCT l.nivel_dato AS nivel
        FROM geo.nivel_local l
       WHERE l.nivel_dato IS NOT NULL
    ), raiz AS (
      SELECT l.ambito_id AS id
        FROM geo.nivel_local l
       WHERE l.nivel_dato IS NOT NULL
       ORDER BY geo.profundidad_de(l.ambito_id, l.cartografia_id, current_date) + l.profundidad_rel, l.ambito_id
       LIMIT 1
    ), de_la_raiz AS (
      SELECT ne.nivel
        FROM indicadores.nivel_esquema ne, raiz r
       WHERE ne.alias_de IS NULL
         AND (ne.entidad_fija_id = r.id
              OR ne.esquema IN (SELECT k.esquema FROM geo.entidad_codigo k
                                 WHERE k.entidad_id = r.id AND k.vigencia @> current_date))
       ORDER BY ne.prioridad, ne.nivel
       LIMIT 1
    )
    SELECT x.nivel FROM locales x
    UNION
    SELECT ne.nivel FROM indicadores.nivel_esquema ne JOIN locales x ON ne.alias_de = x.nivel
    UNION
    SELECT d.nivel FROM de_la_raiz d
  `;
  return [...new Set(filas.map((f) => nivelAWeb(f.nivel)))].sort(porTexto);
}

/** Orden de texto por unidades de código: el mismo en cualquier máquina e idioma. */
function porTexto(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * La preferencia declarada (`indicadores.preferencia_dato`) que aplica a esta
 * petición: el cuerpo del CTE `pref`. Compartido por `resolverFuente` y
 * `candidatosFuente` para que elegir «la fuente» y listar «las fuentes» no puedan
 * discrepar sobre cuál es la titular.
 */
function ctePreferencia(
  indicador: string,
  nivelInd: string | null,
  dimensiones: Record<string, string> | null | undefined,
) {
  return sql`
      SELECT p.dataset, p.fijar_version
      FROM indicadores.preferencia_dato p
      WHERE p.indicador = ${indicador}
        AND (p.nivel = ${nivelInd ?? "*"} OR p.nivel = '*')
        -- La preferencia aplica si es COMPATIBLE con lo que se pide: en las
        -- claves que ambos nombran tienen que coincidir. No vale exigir que lo
        -- declarado esté CONTENIDO en lo pedido: una preferencia que fija cuatro
        -- ejes no se aplicaría nunca a una petición de tres, y el titular de la
        -- celda dejaría de mandar en silencio.
        AND NOT EXISTS (
          SELECT 1 FROM jsonb_each_text(p.dimensiones) pd
           WHERE (${sql.json((dimensiones ?? {}) as never)}::jsonb ->> pd.key) IS NOT NULL
             AND (${sql.json((dimensiones ?? {}) as never)}::jsonb ->> pd.key) <> pd.value
        )
      ORDER BY (p.nivel <> '*') DESC,
               -- Gana la que coincide en MÁS ejes de los que se han pedido: es la
               -- que de verdad habla de esta celda y no de una familia entera.
               (SELECT count(*) FROM jsonb_each_text(p.dimensiones) pd
                 WHERE (${sql.json((dimensiones ?? {}) as never)}::jsonb ->> pd.key) = pd.value) DESC,
               p.prioridad ASC,
               -- A igualdad, la MÁS GENERAL: es la que hace de comodín cuando la
               -- petición no trae expresión. Sin este desempate el orden lo decidía
               -- Postgres, y pib a secas devolvia el real de 2011 de Maddison.
               (SELECT count(*) FROM jsonb_object_keys(p.dimensiones)) ASC,
               p.dataset ASC
      LIMIT 1`;
}

/** El orden de la política entre ediciones. Espera `pref`, `dv` y `d` en el FROM. */
const ORDEN_FUENTE = sql`
      (pref.dataset IS NOT NULL AND dv.dataset = pref.dataset) DESC,
      (pref.fijar_version IS NOT NULL AND dv.id = pref.fijar_version) DESC,
      d.prioridad ASC,
      (dv.estado = 'vigente') DESC,
      dv.vigente_desde DESC NULLS LAST,
      dv.source_id ASC`;

/**
 * De qué EDICIÓN de qué dataset sale este dato — el paso que faltaba.
 *
 * Antes, sin fuente elegida por el usuario, la respuesta la decidían tres
 * heurísticas encadenadas que terminaban en un dedup sin `ORDER BY`: la misma
 * consulta podía devolver el dato del INE o el del FMI según qué fila devolviera
 * Postgres la última. Con `poblacion` (personas contra millones) eso no es un
 * matiz, es otro número.
 *
 * Ahora la elección es explícita y ordenada:
 *   1. la edición que pida el llamante (`sourceId`) — manda siempre;
 *   2. el dataset que pida el llamante, en su edición vigente;
 *   3. `indicadores.preferencia_dato` para (indicador, nivel) y luego (indicador, '*'),
 *      incluida la edición fijada si la hay;
 *   4. `indicadores.dataset.prioridad`, y a igualdad la edición vigente, la más
 *      reciente y por último el `source_id` alfabético (desempate estable).
 *
 * Devuelve `null` si el indicador no tiene ninguna edición catalogada a ese nivel;
 * los llamantes siguen entonces como siempre (sin filtro de fuente), de modo que un
 * catálogo a medio poblar no deja la aplicación sin datos.
 */
async function resolverFuente(
  indicador: string,
  nivelInd: string | null,
  opts: {
    dataset?: string | null;
    sourceId?: string | null;
    /**
     * Expresión pedida. Con un solo `pib`, varios datasets sirven el mismo
     * indicador en el mismo nivel para dimensiones distintas (el WEO corriente,
     * Maddison constante de 2011), así que elegir fuente SIN mirar la expresión
     * devolvía el dataset equivocado y el filtro posterior lo dejaba en cero.
     */
    dimensiones?: Record<string, string> | null;
  } = {},
): Promise<string | null> {
  if (opts.sourceId) return opts.sourceId;

  const datasetCond = opts.dataset ? sql`AND dv.dataset = ${opts.dataset}` : sql``;

  // Un dataset pedido EXPLÍCITAMENTE se honra aunque no cubra el nivel: la respuesta
  // correcta es "este dataset no tiene ese dato", no el dato de otro proveedor. Sin
  // esto, pedir el WEO a nivel provincia devolvía las 52 provincias del INE, que es
  // exactamente la confusión de fuentes que este modelo viene a eliminar.
  const nivelCond =
    nivelInd && !opts.dataset
      ? sql`AND EXISTS (SELECT 1 FROM indicadores.observacion o
                         WHERE o.serie_id = fs.id AND o.nivel = ${nivelInd} AND o.valor IS NOT NULL)`
      : sql`AND EXISTS (SELECT 1 FROM indicadores.observacion o
                         WHERE o.serie_id = fs.id AND o.valor IS NOT NULL)`;

  const [row] = await sql<{ source_id: string }[]>`
    WITH pref AS (
      ${ctePreferencia(indicador, nivelInd, opts.dimensiones)}
    )
    SELECT dv.source_id
    FROM indicadores.fuente_serie fs
    JOIN indicadores.dataset_version dv ON dv.source_id = fs.source_id
    JOIN indicadores.dataset d ON d.codigo = dv.dataset
    LEFT JOIN pref ON true
    WHERE fs.indicador = ${indicador}
      AND dv.estado <> 'retirado'
      AND ${condDimensiones(sql`fs.dimensiones`, opts.dimensiones, indicador)}
      ${datasetCond}
      ${nivelCond}
    GROUP BY dv.source_id, dv.dataset, dv.id, dv.estado, dv.vigente_desde,
             d.prioridad, pref.dataset, pref.fijar_version
    ORDER BY
      ${ORDEN_FUENTE}
    LIMIT 1
  `;
  return row?.source_id ?? null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Licencia efectiva (Bloque 5, migración 078).
//
// Los cuatro flags viven en `raw.raw_sources` y la excepción por serie en
// `indicadores.fuente_serie` (NULL = hereda): el valor efectivo es
// `COALESCE(fs.x, rs.x)`. Toda pregunta es `IS TRUE`: un flag que no consta
// CIERRA la puerta, nunca la abre. La API solo puede rechazar lo que la API
// calcula —servir valores y el rollup—; el resto lo obedece el núcleo puro con
// los flags que viajan en el payload.

/** Columnas de flags tal y como llegan de la BD. */
type FlagsRow = {
  redistribuible: boolean | null;
  derivable: boolean | null;
  comercial: boolean | null;
  copyleft: boolean | null;
  licencia_clasificacion: string | null;
};

function flagsDeFila(r: FlagsRow): FlagsLicencia {
  return {
    redistribuible: r.redistribuible,
    derivable: r.derivable,
    comercial: r.comercial,
    copyleft: r.copyleft,
    clasificacion: (r.licencia_clasificacion as ClasificacionLicencia | null) ?? null,
  };
}

/**
 * Flags efectivos de un CONJUNTO de series de una misma fuente (una consulta, una
 * fuente del catálogo), en tri-estado: basta un `false` para negar, un `null` cierra
 * (queda `NULL`), y el copyleft se hereda si lo lleva cualquiera. Para `fs` y `rs`
 * en el FROM.
 */
const FLAGS_AGREGADOS = sql`
  CASE WHEN bool_or(COALESCE(fs.redistribuible, rs.redistribuible) IS FALSE) THEN false
       WHEN bool_or(COALESCE(fs.redistribuible, rs.redistribuible) IS NULL)  THEN NULL
       ELSE true END AS redistribuible,
  CASE WHEN bool_or(COALESCE(fs.derivable, rs.derivable) IS FALSE) THEN false
       WHEN bool_or(COALESCE(fs.derivable, rs.derivable) IS NULL)  THEN NULL
       ELSE true END AS derivable,
  CASE WHEN bool_or(COALESCE(fs.comercial, rs.comercial) IS FALSE) THEN false
       WHEN bool_or(COALESCE(fs.comercial, rs.comercial) IS NULL)  THEN NULL
       ELSE true END AS comercial,
  CASE WHEN bool_or(COALESCE(fs.copyleft, rs.copyleft) IS TRUE) THEN true
       WHEN bool_or(COALESCE(fs.copyleft, rs.copyleft) IS NULL) THEN NULL
       ELSE false END AS copyleft,
  rs.licencia_clasificacion
`;

/**
 * Predicado de SERVICIO por observación de `v_observacion` (`v`): solo lo redistribuible y, si el
 * sitio monetiza, lo comercial (la procedencia de `/api/procedencia`).
 */
function condServibleVista(): ReturnType<typeof sql> {
  return monetiza()
    ? sql`AND v.redistribuible_efectivo IS TRUE AND v.comercial_efectivo IS TRUE`
    : sql`AND v.redistribuible_efectivo IS TRUE`;
}

/**
 * Resuelve la variante por defecto de un indicador+nivel: prefiere el agregado "total".
 * Si `fuente` (source_id) se indica, se restringe a esa fuente.
 */
async function varianteDefecto(
  indicador: string,
  nivelInd: string,
  fuente?: string | null,
): Promise<Record<string, string> | null> {
  const fuenteCond = fuente ? sql`AND fs.source_id = ${fuente}` : sql``;
  const rows = await sql<{ metadata: Record<string, string>; n: number }[]>`
    SELECT fs.metadata, count(*)::int AS n
    FROM indicadores.fuente_serie fs
    JOIN indicadores.observacion o ON o.serie_id = fs.id
    WHERE fs.indicador = ${indicador} AND o.nivel = ${nivelInd} AND o.valor IS NOT NULL
      ${fuenteCond}
    GROUP BY fs.metadata
    -- El desempate va en SQL (no solo en el sort de abajo) para que dos variantes
    -- con la misma puntuación y el mismo número de observaciones no dependan del
    -- orden en que Postgres devuelva los grupos.
    ORDER BY n DESC, fs.metadata::text ASC
  `;
  if (rows.length === 0) return null;
  // Más "total" primero; a igualdad, la que más observaciones tiene (sort estable
  // sobre un orden ya determinista).
  const mejor = [...rows].sort(
    (a, b) => puntuacionTotal(b.metadata) - puntuacionTotal(a.metadata) || b.n - a.n,
  );
  return mejor[0].metadata;
}

/** Periodo más reciente con datos para un indicador+variante+nivel (opcionalmente de una fuente). */
async function periodoDefecto(
  indicador: string,
  nivelInd: string,
  variante: Record<string, string>,
  fuente?: string | null,
  dims?: Record<string, string> | null,
): Promise<string | null> {
  const fuenteCond = fuente ? sql`AND fs.source_id = ${fuente}` : sql``;
  const [row] = await sql<{ periodo: string }[]>`
    SELECT o.periodo
    FROM indicadores.observacion o
    JOIN indicadores.fuente_serie fs ON fs.id = o.serie_id
    WHERE fs.indicador = ${indicador} AND o.nivel = ${nivelInd}
      AND o.valor IS NOT NULL AND fs.metadata @> ${sql.json(variante as never)}
      AND ${condDimensiones(sql`fs.dimensiones`, dims, indicador)}
      ${fuenteCond}
    -- El AÑO manda sobre la etiqueta por lo mismo que en getIndicadoresDisponibles:
    -- ordenar la etiqueta como texto elegiría el año 999 como el más reciente de una
    -- serie que llega a 2022. La etiqueta sigue desempatando dentro del año (meses,
    -- trimestres).
    ORDER BY o.fecha DESC NULLS LAST, o.anyo DESC, o.periodo DESC
    LIMIT 1
  `;
  return row?.periodo ?? null;
}

// ─────────────────────────────────────────────────────────────────────────────
// La fuente se adapta al AÑO (migración 106 de datamaps-ingest).
//
// `resolverFuente` elige edición sin mirar el periodo: es lo correcto cuando no se
// pide ninguno («el último que tenga»), y por eso se queda como está. Cuando SÍ se
// pide un año, la pregunta cambia: no «cuál es la fuente de este indicador» sino
// «cuál tiene dato ESE año». Las reglas viven en `lib/core/resolucionFuente.ts`;
// aquí solo se le dan los candidatos, ordenados por la misma política y con lo que
// cada uno cubre según `indicadores.catalogo_cobertura`.

/**
 * Las ediciones que publican el indicador en la expresión pedida, en el orden de la
 * política, cada una con si cubre el nivel y si cubre el año.
 *
 * `niveles` es dónde vale tener el dato: el nivel pedido o, con autocompletado,
 * también los pisos de la escalera desde los que se puede reconstruir. `nivelPref`
 * es el que se usa para buscar la preferencia declarada (null = solo la comodín),
 * igual que en `resolverFuente`.
 */
async function candidatosFuente(
  indicador: string,
  niveles: string[],
  nivelPref: string | null,
  opts: {
    anio: number;
    dimensiones?: Record<string, string> | null;
    variante?: Record<string, string> | null;
    /** Edición fijada: entra en la lista aunque esté retirada, porque la pidieron. */
    sourceId?: string | null;
  },
): Promise<FuenteCandidata[]> {
  const servible = monetiza()
    ? sql`bool_and(COALESCE(fs.redistribuible, rs.redistribuible) IS TRUE
                   AND COALESCE(fs.comercial, rs.comercial) IS TRUE)`
    : sql`bool_and(COALESCE(fs.redistribuible, rs.redistribuible) IS TRUE)`;
  const cobertura = sql`
    SELECT 1 FROM indicadores.catalogo_cobertura c
     WHERE c.indicador = ${indicador} AND c.source_id = dv.source_id
       AND c.nivel IN ${sql(niveles)}
       AND c.metadata @> ${sql.json((opts.variante ?? {}) as never)}
       AND ${condDimensiones(sql`c.dimensiones`, opts.dimensiones, indicador)}`;
  const rows = await sql<{
    source_id: string; dataset: string; dataset_nombre: string | null; vintage: string | null;
    estado: FuenteCandidata["estado"]; servible: boolean | null;
    cubre_nivel: boolean; cubre_anio: boolean;
  }[]>`
    WITH pref AS (
      ${ctePreferencia(indicador, nivelPref, opts.dimensiones)}
    )
    SELECT dv.source_id, dv.dataset, d.nombre AS dataset_nombre, dv.vintage, dv.estado,
           ${servible} AS servible,
           EXISTS (${cobertura}) AS cubre_nivel,
           EXISTS (${cobertura} AND c.anyos @> ARRAY[${opts.anio}::smallint]) AS cubre_anio
    FROM indicadores.fuente_serie fs
    JOIN indicadores.dataset_version dv ON dv.source_id = fs.source_id
    JOIN indicadores.dataset d ON d.codigo = dv.dataset
    LEFT JOIN raw.raw_sources rs ON rs.source_id = fs.source_id
    LEFT JOIN pref ON true
    WHERE fs.indicador = ${indicador}
      AND (dv.estado <> 'retirado' OR dv.source_id = ${opts.sourceId ?? ""})
      AND ${condDimensiones(sql`fs.dimensiones`, opts.dimensiones, indicador)}
    GROUP BY dv.source_id, dv.dataset, dv.id, dv.estado, dv.vigente_desde, dv.vintage,
             d.prioridad, d.nombre, pref.dataset, pref.fijar_version
    ORDER BY
      ${ORDEN_FUENTE}
  `;
  return rows.map((r) => ({
    sourceId: r.source_id,
    dataset: r.dataset,
    nombre: r.dataset_nombre,
    vintage: r.vintage,
    estado: r.estado,
    servible: r.servible === true,
    cubreNivel: r.cubre_nivel,
    cubreAnio: r.cubre_anio,
  }));
}

/**
 * La etiqueta de periodo que una fuente sirve para un AÑO. La línea temporal habla
 * en años, pero una serie mensual no tiene ningún periodo «2024»: tiene doce. Se
 * sirve la etiqueta pedida si la fuente la tiene tal cual y, si no, el último
 * periodo de ese año — el cierre, que es lo que alguien espera ver al pararse en
 * 2024. Sale de la matview de cobertura, no de `observacion`.
 */
async function etiquetaDeAnio(
  indicador: string,
  niveles: string[],
  src: string,
  opts: {
    anio: number;
    pedida: string;
    variante?: Record<string, string> | null;
    dimensiones?: Record<string, string> | null;
  },
): Promise<string | null> {
  const anio = String(opts.anio);
  for (const nv of niveles) {
    const va = opts.variante ?? (await varianteDefecto(indicador, nv, src));
    if (!va) continue;
    const [row] = await sql<{ periodo: string }[]>`
      SELECT p AS periodo
      FROM indicadores.catalogo_cobertura c, unnest(c.periodos) p
      WHERE c.indicador = ${indicador} AND c.source_id = ${src} AND c.nivel = ${nv}
        AND c.metadata @> ${sql.json(va as never)}
        AND ${condDimensiones(sql`c.dimensiones`, opts.dimensiones, indicador)}
        AND (p = ${anio} OR starts_with(p, ${anio + "-"}))
      ORDER BY (p = ${opts.pedida}) DESC, p DESC
      LIMIT 1
    `;
    if (row) return row.periodo;
  }
  return null;
}

/**
 * Dónde vale tener el dato: el nivel pedido o, con autocompletado, también cualquier
 * piso por debajo, que es de donde se reconstruye. El nivel pedido va primero para
 * que su etiqueta gane.
 */
function nivelesDeConsulta(nv: string, rollup?: boolean): Promise<string[]> {
  return rollup ? nivelYDebajo(nv) : Promise.resolve([nv]);
}

/** Lo que una consulta con año acaba pidiendo de verdad a la BD. */
export interface ConsultaResuelta {
  /** Edición que sirve el dato; se pasa como `fuente` al resto de consultas. */
  fuente: string;
  /** Etiqueta de periodo que se sirve (la del año, en la fuente elegida). */
  periodo: string;
  resolucion: ResolucionFuente;
}

/**
 * Resuelve UNA vez fuente y periodo para una consulta que pide un año. La ruta pasa
 * el resultado como `fuente` y `periodo` a las consultas de siempre, que con una
 * edición explícita ya no vuelven a elegir nada.
 *
 * Devuelve `null` —y entonces todo sigue como antes de la 106— cuando la petición no
 * trae periodo, cuando su etiqueta no empieza por un año o cuando el indicador no
 * tiene ninguna edición catalogada.
 *
 * Sin ninguna fuente para ese año no se salta a otro: se devuelve la preferida con
 * el periodo tal cual, que no casa con nada, y la respuesta sale vacía y marcada
 * `sinDato`. Un año sin dato es un hecho que hay que enseñar, no un error que tapar
 * con el año de al lado.
 */
export async function resolverConsulta(
  indicador: string,
  nivelWebKey: string,
  opts: OpcionesObservacion & { rollup?: boolean } = {},
): Promise<ConsultaResuelta | null> {
  const anio = anioDeEtiqueta(opts.periodo);
  if (!opts.periodo || anio == null) return null;
  const nv = nivelAInd(nivelWebKey);
  const niveles = await nivelesDeConsulta(nv, opts.rollup);
  const candidatos = await candidatosFuente(indicador, niveles, opts.rollup ? null : nv, {
    anio, dimensiones: opts.dimensiones, variante: opts.variante, sourceId: opts.fuente,
  });
  if (candidatos.length === 0) return null;
  const resolucion = elegirFuente(candidatos, { sourceId: opts.fuente, dataset: opts.dataset, anio });
  const fuente = (resolucion.usada ?? resolucion.preferida)!.sourceId;
  const periodo = resolucion.usada
    ? ((await etiquetaDeAnio(indicador, niveles, fuente, {
        anio, pedida: opts.periodo, variante: opts.variante, dimensiones: opts.dimensiones,
      })) ?? opts.periodo)
    : opts.periodo;
  return { fuente, periodo, resolucion };
}

/**
 * Qué observaciones son las de una ubicación en `indicadores.v_observacion` (alias `v`): las de su
 * código guardado o, si se nombra por su entidad (`id:N`, las de los niveles servidos, fase 3
 * C2b), las de esa entidad y, desde la 171, las de las entidades que la tienen por canónica (un
 * estado de EE. UU. en CGAZ es la entidad de Natural Earth, la del dato).
 */
function condUbicacion(codigo: string, canonica: boolean): Fragmento {
  const c = leerClave(codigo);
  if (!c || !("id" in c)) return sql`v.codigo_ine = ${codigo}`;
  return canonica
    ? sql`(v.entidad_id = ${c.id} OR v.entidad_id IN (SELECT e.id FROM geo.entidad e WHERE e.canonica_id = ${c.id}))`
    : sql`v.entidad_id = ${c.id}`;
}

/** ¿Se nombra la ubicación por su entidad (`id:N`)? Solo entonces importa si la BD tiene la 171. */
const porEntidad = (codigo: string) => {
  const c = leerClave(codigo);
  return c !== null && "id" in c;
};

// ─────────────────────────────────────────────────────────────────────────────
// Procedencia: de qué fuente, serie, licencia y captura sale un dato.
//
// Todo sale de `indicadores.v_observacion`, que la migración 019 creó para esto y
// la 042 completó con proveedor, URLs, estado de la fuente y fecha de captura. Es
// el ÚNICO sitio del que la web lee procedencia de indicadores, para que no haya
// dos versiones de la verdad.
//
// Estas consultas NO están en el camino caliente: se piden al abrir la ficha de un
// dato concreto, así que pueden permitirse los joins que el listado evita.

/** Columnas de procedencia de `v_observacion`, tal y como vienen de la BD. */
type ProcedenciaRow = {
  serie_id: number;
  indicador: string;
  serie_nombre: string | null;
  serie_externa: string | null;
  serie_metadata: Record<string, string> | null;
  unidad: string | null;
  nivel: string;
  periodo: string | null;
  tipo_dato: string | null;
  serie_calculo: string | null;
  serie_derivacion: SerieDerivacion | Record<string, never> | null;
  serie_url: string | null;
  source_id: string;
  fuente_nombre: string | null;
  proveedor: string | null;
  fuente_url: string | null;
  fuente_estado: string | null;
  licencia: string;
  atribucion: string | null;
  atribucion_requerida: boolean;
  snapshot_id: string | null;
  capturado_en: string | null;
} & FlagsRow;

const COLUMNAS_PROCEDENCIA = sql`
  v.serie_id, v.indicador, v.serie_nombre, v.serie_externa, v.serie_metadata,
  v.unidad, v.nivel, v.periodo, v.tipo_dato,
  v.serie_calculo, v.serie_derivacion, v.serie_url,
  v.source_id, v.fuente_nombre, v.proveedor, v.fuente_url, v.fuente_estado,
  v.licencia, v.atribucion, v.atribucion_requerida,
  v.snapshot_id::text AS snapshot_id, v.capturado_en::text AS capturado_en,
  v.redistribuible_efectivo AS redistribuible, v.derivable_efectivo AS derivable,
  v.comercial_efectivo AS comercial, v.copyleft_efectivo AS copyleft,
  v.licencia_clasificacion
`;

/**
 * ¿El jsonb de la serie describe de verdad una derivación? En las series observadas
 * la columna es `{}`, no NULL, así que hay que mirar el contenido y no la presencia.
 */
function esDerivacion(d: ProcedenciaRow["serie_derivacion"]): d is SerieDerivacion {
  return !!d && typeof d === "object" && "formula" in d && Array.isArray((d as SerieDerivacion).operandos);
}

function aSerieProcedencia(r: ProcedenciaRow): SerieProcedencia {
  return {
    serieId: r.serie_id,
    indicador: r.indicador,
    serieNombre: r.serie_nombre,
    serieExterna: r.serie_externa,
    // Un metadata vacío no es una variante: el parser del FMI lo deja así a
    // propósito, y mostrar «{}» sugeriría un desglose que no existe.
    variante: r.serie_metadata && Object.keys(r.serie_metadata).length > 0 ? r.serie_metadata : null,
    unidad: r.unidad?.trim() || null,
    nivel: nivelAWeb(r.nivel),
    periodo: r.periodo,
    tipoDato: r.tipo_dato,
    // Una serie sin marca es observada: es lo que eran todas antes de la 048, y lo
    // que sigue siendo el 99 % del catálogo. Solo se afirma "derivado" cuando la
    // serie trae de verdad su fórmula, para que el fallo sea decir de menos.
    calculo: r.serie_calculo === "derivado" && esDerivacion(r.serie_derivacion)
      ? "derivado"
      // Repartida a las fronteras de la época (migración 143): basta la marca. Su
      // `derivacion` no tiene operandos (es un reparto, no una cuenta entre series).
      : r.serie_calculo === "repartido"
        ? "repartido"
        : "observado",
    derivacion: esDerivacion(r.serie_derivacion) ? r.serie_derivacion : null,
    url: r.serie_url,
    fuente: {
      sourceId: r.source_id,
      nombre: r.fuente_nombre,
      proveedor: r.proveedor,
      urlOficial: r.fuente_url,
      estado: r.fuente_estado,
      licencia: {
        texto: r.licencia,
        atribucion: r.atribucion,
        requerida: r.atribucion_requerida,
        flags: flagsDeFila(r),
      },
    },
    captura: r.snapshot_id || r.capturado_en
      ? { snapshotId: r.snapshot_id, fetchedAt: r.capturado_en }
      : null,
  };
}

type OpcionesObservacion = {
  variante?: Record<string, string> | null;
  /**
   * Expresión CONTROLADA pedida (`fuente_serie.dimensiones`, migración 084):
   * moneda, precios, año base, conversión, normalización. Se filtra con `@>`
   * igual que `variante`, así que `{}` (o ausente) casa con todas las series y
   * el comportamiento sin dimensiones es exactamente el de siempre.
   *
   * Ortogonal a `variante`: aquella es el recorte de metadata CRUDA del
   * proveedor (Sexo, Grupo de edad); esta es vocabulario controlado nuestro.
   */
  dimensiones?: Record<string, string> | null;
  /** Edición concreta (`raw_sources.source_id`). Manda sobre `dataset`. */
  fuente?: string | null;
  /** Dataset (`indicadores.dataset.codigo`): se sirve su edición vigente. */
  dataset?: string | null;
  periodo?: string | null;
};

/**
 * Procedencia del dato de UNA ubicación. Resuelve variante y periodo por defecto
 * igual que `getObservaciones`, para que la ficha describa el dato que se está
 * viendo y no otro de la misma serie.
 */
export async function getProcedenciaObservacion(
  indicador: string,
  nivelWebKey: string,
  codigoIne: string,
  opts: OpcionesObservacion = {},
): Promise<SerieProcedencia | null> {
  const nv = nivelAInd(nivelWebKey);
  const src = await resolverFuente(indicador, nv, { sourceId: opts.fuente, dataset: opts.dataset, dimensiones: opts.dimensiones });
  const va = opts.variante ?? (await varianteDefecto(indicador, nv, src));
  if (!va) return null;
  const per = opts.periodo ?? (await periodoDefecto(indicador, nv, va, src, opts.dimensiones));
  if (!per) return null;
  const fuenteCond = src ? sql`AND v.source_id = ${src}` : sql``;
  // Un fragmento no se espera (`await` lo ejecutaría): la marca de la 171 se pide antes.
  const ubicacion = condUbicacion(codigoIne, porEntidad(codigoIne) && (await hayCanonica()));
  const [row] = await sql<ProcedenciaRow[]>`
    SELECT ${COLUMNAS_PROCEDENCIA}
    FROM indicadores.v_observacion v
    WHERE v.indicador = ${indicador} AND v.nivel = ${nv} AND v.periodo = ${per}
      AND ${ubicacion} AND v.valor IS NOT NULL
      AND v.serie_metadata @> ${sql.json(va as never)}
      AND ${condDimensiones(sql`v.serie_dimensiones`, opts.dimensiones, indicador)}
      ${fuenteCond}
      ${condServibleVista()}
    -- La misma serie que sirve getObservaciones cuando varias se solapan.
    ORDER BY v.serie_id
    LIMIT 1
  `;
  return row ? aSerieProcedencia(row) : null;
}

/**
 * Las FUENTES que sirven una consulta de indicador (sin fijar ubicación). Es lo que
 * necesita la atribución: a quién hay que acreditar por lo que se está viendo.
 *
 * Agrupa por fuente y no por serie a propósito. El INE publica la población como
 * una serie POR PROVINCIA: devolver 52 fichas idénticas salvo el nombre no informa
 * de nada y engorda la respuesta. La serie exacta de una ubicación concreta se pide
 * con `getProcedenciaObservacion`.
 */
export async function getFuentesDeConsulta(
  indicador: string,
  nivelWebKey: string,
  opts: OpcionesObservacion = {},
): Promise<FuenteEnUso[]> {
  const nv = nivelAInd(nivelWebKey);
  const src = await resolverFuente(indicador, nv, { sourceId: opts.fuente, dataset: opts.dataset, dimensiones: opts.dimensiones });
  const va = opts.variante ?? (await varianteDefecto(indicador, nv, src));
  if (!va) return [];
  const per = opts.periodo ?? (await periodoDefecto(indicador, nv, va, src, opts.dimensiones));
  if (!per) return [];
  const fuenteCond = src ? sql`AND v.source_id = ${src}` : sql``;
  const rows = await sql<({
    source_id: string; fuente_nombre: string | null; proveedor: string | null;
    fuente_url: string | null; fuente_estado: string | null; licencia: string;
    atribucion: string | null; atribucion_requerida: boolean;
    n_series: number; unidades: string[] | null; periodo: string;
  } & FlagsRow)[]>`
    SELECT v.source_id, v.fuente_nombre, v.proveedor, v.fuente_url, v.fuente_estado,
           min(v.licencia)   AS licencia,
           min(v.atribucion) AS atribucion,
           bool_or(v.atribucion_requerida) AS atribucion_requerida,
           count(DISTINCT v.serie_id)::int AS n_series,
           array_agg(DISTINCT v.unidad) FILTER (WHERE NULLIF(btrim(v.unidad), '') IS NOT NULL) AS unidades,
           ${per}::text AS periodo,
           CASE WHEN bool_or(v.redistribuible_efectivo IS FALSE) THEN false
                WHEN bool_or(v.redistribuible_efectivo IS NULL)  THEN NULL ELSE true END AS redistribuible,
           CASE WHEN bool_or(v.derivable_efectivo IS FALSE) THEN false
                WHEN bool_or(v.derivable_efectivo IS NULL)  THEN NULL ELSE true END AS derivable,
           CASE WHEN bool_or(v.comercial_efectivo IS FALSE) THEN false
                WHEN bool_or(v.comercial_efectivo IS NULL)  THEN NULL ELSE true END AS comercial,
           CASE WHEN bool_or(v.copyleft_efectivo IS TRUE) THEN true
                WHEN bool_or(v.copyleft_efectivo IS NULL) THEN NULL ELSE false END AS copyleft,
           v.licencia_clasificacion
    FROM indicadores.v_observacion v
    WHERE v.indicador = ${indicador} AND v.nivel = ${nv} AND v.periodo = ${per}
      AND v.valor IS NOT NULL
      AND v.serie_metadata @> ${sql.json(va as never)}
      AND ${condDimensiones(sql`v.serie_dimensiones`, opts.dimensiones, indicador)}
      ${fuenteCond}
      ${condServibleVista()}
    GROUP BY v.source_id, v.fuente_nombre, v.proveedor, v.fuente_url, v.fuente_estado,
             v.licencia_clasificacion
    ORDER BY v.source_id
  `;
  return rows.map((r) => ({
    sourceId: r.source_id,
    nombre: r.fuente_nombre,
    proveedor: r.proveedor,
    urlOficial: r.fuente_url,
    estado: r.fuente_estado,
    licencia: {
      texto: r.licencia,
      atribucion: r.atribucion,
      requerida: r.atribucion_requerida,
      flags: flagsDeFila(r),
    },
    nSeries: r.n_series,
    // Solo se afirma la unidad si TODAS las series de la fuente coinciden.
    unidad: r.unidades?.length === 1 ? r.unidades[0] : null,
    periodo: r.periodo,
  }));
}

/** Fuente de la que salieron los resultados de una elección (`eleccion.source_id`). */
export async function getFuenteEleccion(eleccionId: string): Promise<FuenteDataset | null> {
  const [row] = await sql<({
    source_id: string; name: string | null; provider: string | null;
    official_url: string | null; ingestion_status: string | null;
    license: string; attribution_required: boolean;
  } & FlagsRow)[]>`
    SELECT rs.source_id, rs.name, rs.provider, rs.official_url, rs.ingestion_status,
           rs.license, rs.attribution_required,
           rs.redistribuible, rs.derivable, rs.comercial, rs.copyleft, rs.licencia_clasificacion
    FROM elections.eleccion e
    JOIN raw.raw_sources rs ON rs.source_id = e.source_id
    WHERE e.id = ${eleccionId} AND e.deleted_at IS NULL
  `;
  if (!row) return null;
  return {
    sourceId: row.source_id,
    nombre: row.name,
    proveedor: row.provider,
    urlOficial: row.official_url,
    estado: row.ingestion_status,
    // `raw_sources` no guarda un texto de atribución propio: el crédito se compone
    // del proveedor y el nombre del dataset, como hace el pipeline de ingesta.
    // Los flags se MUESTRAN pero no cortan: lo electoral cuelga de una fuente
    // `candidate` con condiciones por confirmar y el simulador entero es derivación.
    licencia: {
      texto: row.license,
      atribucion: [row.provider, row.name].filter(Boolean).join(" · ") || null,
      requerida: row.attribution_required,
      flags: flagsDeFila(row),
    },
  };
}

function fuenteDeRawSource(row: {
  source_id: string; name: string | null; provider: string | null;
  official_url: string | null; ingestion_status: string | null;
  license: string; attribution_required: boolean;
} & FlagsRow): FuenteDataset {
  return {
    sourceId: row.source_id,
    nombre: row.name,
    proveedor: row.provider,
    urlOficial: row.official_url,
    estado: row.ingestion_status,
    licencia: {
      texto: row.license,
      atribucion: [row.provider, row.name].filter(Boolean).join(" · ") || null,
      requerida: row.attribution_required,
      flags: flagsDeFila(row),
    },
  };
}

/**
 * Fuente de las FRONTERAS de las circunscripciones de una elección (117). Cada
 * elección puede dibujarse con una fuente distinta (Bundeswahlleiterin, los contornos
 * de data.gouv, las ADM1 de geoBoundaries para los distritos portugueses): se acredita
 * la que de verdad tiene fronteras vigentes en la fecha de la elección. Si hay varias
 * (no debería), la que más circunscripciones dibuja.
 */
export async function getFuenteGeomCircunscripcion(
  eleccionId: string,
): Promise<FuenteDataset | null> {
  const [row] = await sql<({
    source_id: string; name: string | null; provider: string | null;
    official_url: string | null; ingestion_status: string | null;
    license: string; attribution_required: boolean;
  } & FlagsRow)[]>`
    SELECT rs.source_id, rs.name, rs.provider, rs.official_url, rs.ingestion_status,
           rs.license, rs.attribution_required,
           rs.redistribuible, rs.derivable, rs.comercial, rs.copyleft, rs.licencia_clasificacion
    FROM elections.circunscripcion ci
    JOIN elections.eleccion e ON e.id = ci.eleccion_id
    JOIN geo.entidad_frontera fr ON fr.entidad_id = ci.entidad_id AND fr.vigencia @> e.fecha
    JOIN raw.raw_sources rs ON rs.source_id = fr.fuente_id
    WHERE ci.eleccion_id = ${eleccionId} AND e.deleted_at IS NULL
    GROUP BY rs.source_id, rs.name, rs.provider, rs.official_url, rs.ingestion_status,
             rs.license, rs.attribution_required,
             rs.redistribuible, rs.derivable, rs.comercial, rs.copyleft, rs.licencia_clasificacion
    ORDER BY count(*) DESC
    LIMIT 1
  `;
  return row ? fuenteDeRawSource(row) : null;
}

/**
 * El índice de procedencia por el que se llegó a la fuente de una elección (119):
 * Poliwave publica la lista de fuentes primarias de cada jurisdicción y es de ahí de
 * donde salieron los enlaces de las elecciones de fuera de España. Se acredita como
 * índice (no es un dato), solo si la fuente de la elección figura en él. España no
 * lo necesita: su fuente es anterior al índice.
 *
 * El `<> 'ES-CD'` sigue escrito (fase 5, P10a): el índice cargado (`elecciones-fuentes-load`)
 * SÍ trae el enlace del MIR de España adoptado como `mir_infoelectoral_resultados`, así que
 * sin él las generales acreditarían el índice. Quitarlo pide un dato que diga qué enlaces
 * adoptados no se acreditan (una columna de `elections.jurisdiccion_fuente`, en la ingesta).
 */
export async function getIndiceProcedenciaEleccion(
  eleccionId: string,
): Promise<FuenteDataset | null> {
  const [row] = await sql<({
    source_id: string; name: string | null; provider: string | null;
    official_url: string | null; ingestion_status: string | null;
    license: string; attribution_required: boolean;
  } & FlagsRow)[]>`
    SELECT rs.source_id, rs.name, rs.provider, rs.official_url, rs.ingestion_status,
           rs.license, rs.attribution_required,
           rs.redistribuible, rs.derivable, rs.comercial, rs.copyleft, rs.licencia_clasificacion
    FROM elections.eleccion e
    JOIN elections.jurisdiccion_fuente jf
      ON jf.source_id = e.source_id AND jf.jurisdiccion_id = e.jurisdiccion_id
    JOIN raw.raw_sources rs ON rs.source_id = jf.indice_source_id
    WHERE e.id = ${eleccionId} AND e.jurisdiccion_id <> 'ES-CD' AND e.deleted_at IS NULL
    LIMIT 1
  `;
  return row ? fuenteDeRawSource(row) : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// La escalera del autocompletado, para quien aún resuelve con el código de antes
// (`resolverConsulta`, `/api/procedencia`). El autocompletado del dato lo hace la ruta general
// (`lib/datos/rollup.ts`, fase 4) desde D3.
// ─────────────────────────────────────────────────────────────────────────────

/** El nivel y, debajo, los de sus escaleras, del más cercano al más hondo: de dónde se reconstruye. */
async function nivelYDebajo(nivelInd: string): Promise<string[]> {
  const debajo = nivelesBajo(peldanosDe(await leerEscaleras(), nivelInd));
  return [nivelInd, ...debajo.filter((n) => n !== nivelInd)];
}

// ─────────────────────────────────────────────────────────────────────────────
// CRUD de la TAXONOMÍA de indicadores (`indicadores.indicador`) — dato persistente.
// Las observaciones y series vienen de la ingesta (no se editan a mano aquí).

/**
 * La taxonomía con su regla de agregación (161). Las columnas de la regla se leen por
 * `to_jsonb(i)`, que da `NULL` si no existen: con una BD anterior a la 161 la lista sigue
 * saliendo, sin regla (el alta y la edición, en cambio, las nombran y fallan con 42703).
 *
 * Sin las medidas de un dominio (fase 5: las electorales de la migración 180, con `dominio`):
 * no tienen series y su regla la lleva su módulo; el panel no las enseña ni las edita ni las borra
 * (`updateIndicador` y `deleteIndicador` tampoco las tocan). `to_jsonb(i) ->> 'dominio'` es `NULL`
 * sin la columna: vale antes y después de la 180.
 */
export async function listIndicadorCatalogo(): Promise<IndicadorCatalogo[]> {
  return sql<IndicadorCatalogo[]>`
    SELECT i.codigo, i.nombre, i.unidad_defecto, i.descripcion,
           (SELECT count(*)::int FROM indicadores.fuente_serie fs WHERE fs.indicador = i.codigo) AS n_series,
           x.j ->> 'magnitud' AS magnitud,
           x.j ->> 'agregacion' AS agregacion,
           x.j ->> 'peso_indicador' AS peso_indicador,
           COALESCE(x.j -> 'peso_dimensiones', '{}'::jsonb) AS peso_dimensiones,
           COALESCE(x.j -> 'peso_hereda', '[]'::jsonb) AS peso_hereda
      FROM indicadores.indicador i
     CROSS JOIN LATERAL (SELECT to_jsonb(i) AS j) x
     WHERE x.j ->> 'dominio' IS NULL
     ORDER BY i.codigo
  `;
}

/** Los campos de la regla, como parámetros (`peso_dimensiones` en jsonb, `peso_hereda` en text[]). */
function paramsRegla(r: ReglaIndicadorAdmin) {
  return {
    magnitud: r.magnitud,
    agregacion: r.agregacion,
    peso: r.peso_indicador,
    dims: sql.json({ ...r.peso_dimensiones } as never),
    hereda: [...r.peso_hereda],
  };
}

export async function createIndicador(
  input: {
    codigo: string;
    nombre: string;
    unidad_defecto: string;
    descripcion: string;
  } & ReglaIndicadorAdmin,
): Promise<{ codigo: string }> {
  const r = paramsRegla(input);
  const [row] = await sql<{ codigo: string }[]>`
    INSERT INTO indicadores.indicador
      (codigo, nombre, unidad_defecto, descripcion,
       magnitud, agregacion, peso_indicador, peso_dimensiones, peso_hereda)
    VALUES (${input.codigo}, ${input.nombre}, ${input.unidad_defecto}, ${input.descripcion},
            ${r.magnitud}, ${r.agregacion}, ${r.peso}, ${r.dims}::jsonb, ${r.hereda}::text[])
    RETURNING codigo
  `;
  return row;
}

export async function updateIndicador(
  codigo: string,
  input: { nombre: string; unidad_defecto: string; descripcion: string } & ReglaIndicadorAdmin,
): Promise<boolean> {
  const r = paramsRegla(input);
  const res = await sql`
    UPDATE indicadores.indicador i
    SET nombre = ${input.nombre}, unidad_defecto = ${input.unidad_defecto},
        descripcion = ${input.descripcion},
        magnitud = ${r.magnitud}, agregacion = ${r.agregacion}, peso_indicador = ${r.peso},
        peso_dimensiones = ${r.dims}::jsonb, peso_hereda = ${r.hereda}::text[]
    WHERE i.codigo = ${codigo} AND to_jsonb(i) ->> 'dominio' IS NULL
  `;
  return res.count > 0;
}

/**
 * ¿Sirve `codigo` de peso de una media ponderada? Tiene que existir y sumarse: ponderar por
 * una medida que a su vez se promedia daría una media de medias.
 */
export async function esPesoSumable(codigo: string): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM indicadores.indicador WHERE codigo = ${codigo} AND agregacion = 'suma' LIMIT 1
  `;
  return rows.length > 0;
}

/** ¿Tiene series colgando? (bloquea el borrado para no dejar series huérfanas). */
export async function indicadorTieneSeries(codigo: string): Promise<boolean> {
  const rows = await sql`SELECT 1 FROM indicadores.fuente_serie WHERE indicador = ${codigo} LIMIT 1`;
  return rows.length > 0;
}

export async function deleteIndicador(codigo: string): Promise<boolean> {
  // Una medida de un dominio (fase 5, migración 180) no se borra desde aquí: ver `listIndicadorCatalogo`.
  const res = await sql`
    DELETE FROM indicadores.indicador i WHERE i.codigo = ${codigo} AND to_jsonb(i) ->> 'dominio' IS NULL
  `;
  return res.count > 0;
}

// ─────────────────────────────────────────────────────────────────────────────
// Atributos de UBICACIONES (`geo.*`) que solo viven en la tabla de nivel: los edita la
// ficha de /admin/territorios (PATCH de /api/admin/ubicaciones). La jerarquía y la
// geometría se gestionan sobre el modelo único (`geo.gestion_*`, /api/admin/territorios).
// El nivel es una lista blanca (no se interpola tabla desde input del usuario).

export type NivelUbicacion = "nacion" | "ccaa" | "provincia" | "municipio";

export function esNivelUbicacion(n: string): n is NivelUbicacion {
  return n === "nacion" || n === "ccaa" || n === "provincia" || n === "municipio";
}

/**
 * Actualiza atributos editables de una ubicación. `nombre` en todos los niveles;
 * `extra` = escaños (provincia) o población (municipio); ignorado en nacion/ccaa.
 */
export async function updateUbicacion(
  nivel: NivelUbicacion,
  id: number,
  input: { nombre: string; extra?: number | null },
): Promise<boolean> {
  let res;
  switch (nivel) {
    case "nacion":
      res = await sql`UPDATE geo.nacion SET nombre = ${input.nombre} WHERE id = ${id} AND deleted_at IS NULL`;
      break;
    case "ccaa":
      res = await sql`UPDATE geo.comunidad_autonoma SET nombre = ${input.nombre} WHERE id = ${id} AND deleted_at IS NULL`;
      break;
    case "provincia":
      // `extra` AUSENTE = no se toca: renombrar una provincia no puede dejarla sin escaños.
      res = input.extra === undefined
        ? await sql`UPDATE geo.provincia SET nombre = ${input.nombre} WHERE id = ${id} AND deleted_at IS NULL`
        : await sql`UPDATE geo.provincia SET nombre = ${input.nombre}, escanos_congreso = ${input.extra ?? 0} WHERE id = ${id} AND deleted_at IS NULL`;
      break;
    case "municipio":
      res = input.extra === undefined
        ? await sql`UPDATE geo.municipio SET nombre = ${input.nombre} WHERE id = ${id} AND deleted_at IS NULL`
        : await sql`UPDATE geo.municipio SET nombre = ${input.nombre}, poblacion = ${input.extra} WHERE id = ${id} AND deleted_at IS NULL`;
      break;
  }
  return res.count > 0;
}

/** El partido de un mandato, tal como lo enseñan la ficha de la entidad y la lente Gobierno: «(PP, derecha)». */
export interface PartidoMandato {
  sigla: string | null;
  nombre: string | null;
  posicion: string | null;
  posicionLabel: string | null;
  /** Viene del catálogo editorial y no de una fuente. */
  editorial: boolean;
  fuente: string | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Quién gobierna una unidad en una fecha (tarea 08, fase 4: la lente «Gobierno»): la forma que daba
// `/api/gobierno` (se fue en la fase 6, H7). Hoy es la medida `gobierno` de `/api/datos`, del proveedor
// del módulo histórico (`lib/dominios/historico/servidor/proveedor.ts`, sobre `hist.gobierno_celdas`
// de la 188), que lleva este detalle en `filas.d`; aquí quedan sus tipos, que lee el cliente.
// ─────────────────────────────────────────────────────────────────────────────

/** El partido del gobernante en la fecha, o `null` si la fuente no lo dice. */
export interface PartidoGobierno {
  id: string;
  nombre: string | null;
  sigla: string | null;
  color: string | null;
  /** Clave de `hist.posicion_politica` (`derecha`, `centroizquierda`…). */
  posicion: string | null;
  /** Su rótulo («Derecha»). */
  posicionLabel: string | null;
  /** -3 extrema izquierda … 3 extrema derecha; `null` = transversal o sin posición. */
  eje: number | null;
  /** Bloque de `/admin` (`elections.espectro`) o el signo del eje. */
  bloque: string | null;
}

/** Quién gobierna una unidad pedida en la fecha. */
export interface GobiernoEn {
  /** El token pedido (`ccaa:09`): es como el cliente casa la fila con su feature. */
  clave: string;
  entidadId: number;
  /** El mandato es de una unidad superior (la provincia hereda el de su comunidad). */
  heredado: boolean;
  origen: { id: number; nombre: string | null };
  rol: string;
  persona: string | null;
  qidPersona: string | null;
  partido: PartidoGobierno | null;
  /** Por qué ese partido (`fechado`, `calificador`, `editorial`…) o por qué ninguno
   *  (`ambiguo`, `sin_afiliacion`). */
  motivoPartido: string | null;
  desde: string | null;
  hasta: string | null;
  precision: string | null;
  /** El mandato es cierto en la fecha y no solo posible. */
  cierto: boolean;
  fuenteMandato: string | null;
  fuentePartido: string | null;
  licencias: string[];
}
