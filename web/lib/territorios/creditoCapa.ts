// ─────────────────────────────────────────────────────────────────────────────
// EL CRÉDITO DE UNA CAPA (generalización, fase 6, H2): de quién son las lindes que se dibujan, con
// su licencia, desde el registro único de fuentes (`raw.v_fuente`, migración 186) y la licencia
// efectiva (`raw.v_licencia_efectiva`). Un solo camino para `/api/geom` (`credito`) y para el
// adaptador de procedencia de la geometría de un nivel (`/api/procedencia?kind=geom`), que antes
// leían `world.source` y `raw.raw_sources` cada uno a su manera (`getFuenteGeom`, fuera).
//
// QUÉ FUENTE ACREDITA. La de la profundidad, no la de la cartografía: `geo.cartografia_fuente`
// (`geo.v_cartografia.fuentes_por_nivel`) dice qué fuente cubre cada profundidad (en `ign_es`, el
// IGN de 1 a 3 y el seccionado del INE en 4). Sin fuente por nivel, la ficha de la cartografía en el
// registro (`fuente_id` = su id: la de `world.source`, con su versión y su URL de licencia) y, si no
// la tiene, su fuente principal (`raw_source_id`).
//
// LICENCIA POR UNIDAD. Una fuente que licencia cada unidad país×nivel por separado (gbOpen: la fila
// de la fuente lleva el caso más restrictivo) se acredita por la unidad del país del ámbito
// (`ambito='unidad'` de `raw.v_licencia_efectiva`): su texto, su atribución y sus flags. Y la puerta
// (`decidirCapa`) decide por esa unidad.
//
// LA FORMA es la de siempre (`FuenteDataset`): con una ficha de `world.source` el nombre lleva la
// versión, el texto de la licencia su URL, el crédito se exige y los flags no constan (`null`), como
// los daba `getFuenteGeom`; con una fila del registro, sus flags y «proveedor · nombre».
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { PROFUNDIDAD_PAIS, leerClave } from "@/lib/core/clave";
import type { ClasificacionLicencia, FlagsLicencia } from "@/lib/core/licencias";
import { LICENCIA_DESCONOCIDA, cartografiaDe, cartografiasConFecha } from "@/lib/core/cartografia";
import { ESQUEMA_PAIS } from "@/lib/agentes/etiquetas";
import { asegurarCartografias } from "@/lib/catalogo/metaDatoServidor";
import { decidirCapa, esCapaNoComercial, type DecisionCapa, type LicenciaCapa } from "@/lib/datos/licencia";
import type { FuenteDataset } from "@/lib/types";
import { leerNiveles } from "./ubicaciones";

/** Una fila de `raw.v_fuente` (contrato de la 186). */
export type FilaVFuente = {
  fuente_id: string;
  raw_source_id: string;
  origen: string;
  nombre: string | null;
  proveedor: string | null;
  url_oficial: string | null;
  version: string | null;
  estado: string | null;
  licencia: string | null;
  licencia_spdx: string | null;
  licencia_url: string | null;
  atribucion: string | null;
  atribucion_requerida: boolean | null;
  redistribuible: boolean | null;
  derivable: boolean | null;
  comercial: boolean | null;
  copyleft: boolean | null;
  licencia_clasificacion: string | null;
};

/** La licencia de una unidad cartográfica (`raw.v_licencia_efectiva`, `ambito='unidad'`). */
export type FilaLicenciaUnidad = {
  licencia: string | null;
  licencia_spdx: string | null;
  atribucion: string | null;
  redistribuible: boolean | null;
  derivable: boolean | null;
  comercial: boolean | null;
  copyleft: boolean | null;
  no_comercial: boolean | null;
  licencia_clasificacion: string | null;
};

const COLUMNAS_V_FUENTE = sql`
  v.fuente_id, v.raw_source_id, v.origen, v.nombre, v.proveedor, v.url_oficial, v.version, v.estado,
  v.licencia, v.licencia_spdx, v.licencia_url, v.atribucion, v.atribucion_requerida,
  v.redistribuible, v.derivable, v.comercial, v.copyleft, v.licencia_clasificacion`;

function flagsDe(f: {
  redistribuible: boolean | null; derivable: boolean | null; comercial: boolean | null;
  copyleft: boolean | null; licencia_clasificacion: string | null;
}): FlagsLicencia {
  return {
    redistribuible: f.redistribuible,
    derivable: f.derivable,
    comercial: f.comercial,
    copyleft: f.copyleft,
    clasificacion: (f.licencia_clasificacion as ClasificacionLicencia | null) ?? null,
  };
}

/** El crédito de una fila del registro, con la forma de siempre (ver la cabecera). */
export function creditoDeFuente(f: FilaVFuente): FuenteDataset {
  if (f.origen === "world") {
    return {
      sourceId: f.fuente_id,
      nombre: f.version ? `${f.nombre} (${f.version})` : f.nombre,
      proveedor: f.proveedor,
      urlOficial: f.url_oficial,
      // Una ficha de `world.source` es un dataset ya integrado: sin estado operativo.
      estado: null,
      licencia: {
        texto: f.licencia_url ? `${f.licencia ?? ""} (${f.licencia_url})` : (f.licencia ?? ""),
        atribucion: f.atribucion,
        requerida: f.atribucion_requerida !== false,
        // Los flags de la ficha son los de su fuente del registro (el caso más restrictivo en una
        // que licencia por unidad): la ficha no los enseñaba y sigue sin enseñarlos.
        flags: null,
      },
    };
  }
  return {
    sourceId: f.fuente_id,
    nombre: f.nombre,
    proveedor: f.proveedor,
    urlOficial: f.url_oficial,
    estado: f.estado,
    licencia: {
      texto: f.licencia ?? "",
      // «proveedor · nombre», como lo compone la vista (y antes `getFuenteGeom`).
      atribucion: f.atribucion,
      requerida: f.atribucion_requerida !== false,
      flags: flagsDe(f),
    },
  };
}

/** El crédito de una fuente con la licencia de una de sus unidades (texto, atribución y flags). */
export function creditoDeUnidad(f: FilaVFuente, u: FilaLicenciaUnidad): FuenteDataset {
  const base = creditoDeFuente(f);
  return {
    ...base,
    licencia: {
      texto: u.licencia ?? base.licencia.texto,
      atribucion: u.atribucion ?? base.licencia.atribucion,
      requerida: base.licencia.requerida,
      flags: flagsDe(u),
    },
  };
}

/** La licencia con que decide la puerta: la de la unidad si la hay; si no, la de la cartografía del catálogo. */
function licenciaDeDecision(cartografia: string, unidad: FilaLicenciaUnidad | null): LicenciaCapa | null {
  if (unidad) return { comercial: unidad.comercial, noComercial: unidad.no_comercial };
  const c = cartografiaDe(cartografia);
  // Sin la 187 el catálogo no sabe la licencia (`LICENCIA_DESCONOCIDA`): no se decide aquí, como antes.
  if (!c || c.licencia === LICENCIA_DESCONOCIDA) return null;
  return c.licencia;
}

/** La entidad del ámbito de una petición (`id:N` o `esquema:codigo`), o `null`. */
async function entidadDelAmbito(ambito: string | null): Promise<number | null> {
  const k = ambito === null ? null : leerClave(ambito);
  if (!k) return null;
  if ("id" in k) return k.id;
  // Un `esquema:codigo`; un `nivel:codigo` no casa con ningún esquema y se queda sin unidad.
  const [f] = await sql<{ entidad_id: number }[]>`
    SELECT entidad_id::int AS entidad_id FROM geo.entidad_codigo
     WHERE esquema = ${k.prefijo} AND codigo = ${k.codigo}
     ORDER BY primario DESC LIMIT 1
  `;
  return f?.entidad_id ?? null;
}

/** La fuente que acredita una profundidad de una cartografía (ver la cabecera), o `null`. */
async function fuenteDeLaProfundidad(cartografia: string, profundidad: number): Promise<FilaVFuente | null> {
  const [f] = await sql<FilaVFuente[]>`
    SELECT ${COLUMNAS_V_FUENTE}
      FROM geo.v_cartografia c
      CROSS JOIN LATERAL (
        SELECT COALESCE(
          (SELECT x->>'fuente_id' FROM jsonb_array_elements(c.fuentes_por_nivel) x
            WHERE ${profundidad}::int BETWEEN (x->>'profundidad_desde')::int AND (x->>'profundidad_hasta')::int
            ORDER BY (x->>'profundidad_desde')::int DESC LIMIT 1),
          (SELECT w.fuente_id FROM raw.v_fuente w WHERE w.fuente_id = c.id),
          c.raw_source_id) AS fuente_id
      ) e
      JOIN raw.v_fuente v ON v.fuente_id = e.fuente_id
     WHERE c.id = ${cartografia}
  `;
  return f ?? null;
}

/** La licencia de la unidad país×nivel del ámbito, si la fuente licencia por unidad. */
async function licenciaDeLaUnidad(
  f: FilaVFuente,
  cartografia: string,
  profundidad: number,
  ambito: string | null,
): Promise<FilaLicenciaUnidad | null> {
  // Solo una fuente sin licencia propia (`licencia_spdx` nulo: «por unidad») se acredita por unidad;
  // una con la suya (CGAZ, Natural Earth) se acredita por su ficha aunque tenga filas de unidad.
  if (f.licencia_spdx !== null) return null;
  const entidad = await entidadDelAmbito(ambito);
  const [u] = await sql<FilaLicenciaUnidad[]>`
    WITH pais AS (
      SELECT ec.codigo
        FROM geo.ubicacion_nivel un
        JOIN geo.entidad_codigo ec ON ec.entidad_id = COALESCE(un.pais_id, un.entidad_id) AND ec.esquema = ${ESQUEMA_PAIS}
       WHERE un.entidad_id = ${entidad}::bigint AND un.cartografia_id = ${cartografia}
       LIMIT 1
    )
    SELECT l.licencia, l.licencia_spdx, l.atribucion, l.redistribuible, l.derivable, l.comercial,
           l.copyleft, l.no_comercial, l.licencia_clasificacion
      FROM raw.v_licencia_efectiva l
     WHERE l.ambito = 'unidad' AND l.raw_source_id = ${f.raw_source_id} AND l.unidad_nivel = ${profundidad}::int
       AND (l.unidad_iso3 IS NULL OR l.unidad_iso3 = (SELECT codigo FROM pais))
     ORDER BY l.unidad_iso3 NULLS LAST
     LIMIT 1
  `;
  return u ?? null;
}

/** Lo que `/api/geom` sabe del crédito de lo que sirve. */
export interface CreditoCapa {
  credito: FuenteDataset | null;
  /** La puerta sobre esa capa; `null` si no se sabe su licencia (BD sin la 187): se decide como antes. */
  decision: DecisionCapa | null;
}

/**
 * El crédito de las lindes de una cartografía en una profundidad, bajo un ámbito (para la licencia
 * por unidad), y la decisión de la puerta sobre ellas. `cache` es la de la respuesta si la capa es
 * comercial.
 */
export async function creditoDeCapa(
  cartografia: string,
  profundidad: number,
  ambito: string | null,
  cache: string,
): Promise<CreditoCapa> {
  await asegurarCartografias();
  const f = await fuenteDeLaProfundidad(cartografia, profundidad);
  const unidad = f ? await licenciaDeLaUnidad(f, cartografia, profundidad, ambito) : null;
  const licencia = licenciaDeDecision(cartografia, unidad);
  return {
    credito: f ? (unidad ? creditoDeUnidad(f, unidad) : creditoDeFuente(f)) : null,
    decision: licencia === null ? null : decidirCapa(licencia, { cache }),
  };
}

/**
 * ¿Es no comercial la capa de una interpretación? La licencia del catálogo si la sabe; si no (BD sin la
 * 187), la efectiva de su fuente (`raw.v_licencia_efectiva`), nunca una consulta propia de licencias.
 * De esto depende con qué caché se sirve cuando la puerta no tiene el catálogo.
 */
export async function esInterpretacionNoComercial(interpretacion: string): Promise<boolean> {
  const l = licenciaDeDecision(interpretacion, null);
  if (l) return esCapaNoComercial(l);
  const filas = await sql<{ no_comercial: boolean | null }[]>`
    SELECT e.no_comercial
      FROM hist.v_interpretacion_licencia l
      JOIN raw.v_licencia_efectiva e ON e.ambito = 'fuente' AND e.clave = l.raw_source_id
     WHERE l.interpretacion = ANY(${[interpretacion]}::text[])
  `;
  return filas.some((f) => f.no_comercial === true);
}

/** La puerta sobre una cartografía pedida, ANTES de leer nada: `null` si el catálogo no sabe su licencia. */
export async function decidirCartografia(cartografia: string): Promise<DecisionCapa | null> {
  await asegurarCartografias();
  const licencia = licenciaDeDecision(cartografia, null);
  return licencia === null ? null : decidirCapa(licencia);
}

/**
 * La procedencia de las geometrías de un nivel del dato (`/api/procedencia?kind=geom`, panel interno
 * y créditos del pie): sustituye a `getFuenteGeom` leyendo el registro (`raw.v_fuente`). En el nivel
 * de los países del mundo (y en el de encima, las subregiones, que son la unión de sus fronteras; los
 * dos por su profundidad en `geo.niveles_de`, no por su nombre), la ficha de la cartografía elegida
 * (`fuente`, o la de defecto) si tiene países que dibujar o es la del modelo con fecha; en los demás,
 * la fuente que el catálogo de niveles declara para el nivel. Una capa que la puerta no deja servir
 * no se acredita (`null`).
 */
export async function creditoDeNivel(nivel: string, fuente: string | null): Promise<FuenteDataset | null> {
  await asegurarCartografias();
  // Más arriba (las regiones del mundo) no se acreditaba ninguna ficha y sigue sin acreditarse.
  const profundidad = (await leerNiveles(null, null, null)).find((n) => n.nivel_dato === nivel)?.profundidad;
  const delMundo = profundidad === PROFUNDIDAD_PAIS || profundidad === PROFUNDIDAD_PAIS - 1;
  if (!delMundo) {
    const [f] = await sql<FilaVFuente[]>`
      SELECT ${COLUMNAS_V_FUENTE}
        FROM geo.nivel n
        JOIN raw.v_fuente v ON v.fuente_id = n.geom_source_id
       WHERE n.key = ${nivel}
    `;
    return f ? creditoDeFuente(f) : null;
  }
  // Sin elegir, la cartografía de defecto del catálogo (`geo.cartografia.defecto`).
  const id =
    fuente ?? (await sql<{ id: string }[]>`SELECT id FROM geo.cartografia WHERE defecto ORDER BY orden LIMIT 1`)[0]?.id ?? null;
  if (id === null) return null;
  const d = await decidirCartografia(id);
  if (d && !d.servir) return null;
  // Las cartografías con fecha sin interpretación propia (la del modelo): su ficha acredita lindes que
  // no están en `world.country_boundary`.
  const delModelo = cartografiasConFecha().filter((c) => c.interpretacion === null).map((c) => c.id);
  const [f] = await sql<FilaVFuente[]>`
    SELECT ${COLUMNAS_V_FUENTE}
      FROM raw.v_fuente v
     WHERE v.fuente_id = ${id}
       AND (v.fuente_id = ANY(${delModelo}::text[])
            OR EXISTS (SELECT 1 FROM world.country_boundary b WHERE b.source_id = v.fuente_id))
  `;
  return f ? creditoDeFuente(f) : null;
}
