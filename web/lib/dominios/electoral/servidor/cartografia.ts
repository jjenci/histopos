/**
 * EL LECTOR DE LA CARTOGRAFÍA ELECTORAL (fase 3, C13; servidor): las circunscripciones de UNA elección
 * en UN tier por el camino general de `/api/geom` (`?ambito=<su país>&nivel=<k>&cartografia=electoral:
 * <elección>:<tier>`), con la forma de cualquier otra cartografía (`lib/territorios/geometria.ts`):
 * cada feature con `id` = su entidad y `{clave, nombre, codigo, esquema, padre, nHijos, profundidad}`.
 * Lo registra el módulo en `lib/dominios/servidor.ts`; la ruta lo llama sin saber de qué es.
 *
 * Dos niveles bajo el país de la elección (`../cartografia.ts`):
 *  - `2`, las circunscripciones de la vista: las del tier que no CONTIENEN a otra del mismo tier
 *    (`geo.entidad_jerarquia`, `contiene`; los 16 Länder del tier 2 alemán contienen a sus 299
 *    Wahlkreise y no son unidades de la vista: se solaparían en el mapa y se sumarían dos veces);
 *  - `1`, las que las contienen, de cualquier tier (el Land de un Wahlkreis, el plurinominale de un
 *    uninominale): su frontera superior.
 * Quién contiene a quién viaja como el `padre` de cada unidad (la que la contiene, del tier más alto;
 * sin ninguna, `null`), no como marcas que cada consumidor interpreta (ELL-61).
 *
 * La IDENTIDAD de una circunscripción es la de su elección: su código en el esquema con que se cargó
 * (`circunscripcion.esquema`; sin código, su entidad), el mismo con que la nombran sus resultados
 * (`/api/results?nivel=circunscripcion`), sus colores del mapa político y los enlaces (`sel=`). Por
 * eso `clave` es ese código y `codigo`/`esquema` van vacíos: no hay otro que enseñar. Tampoco declara
 * `profundidad`: no está en el árbol del núcleo (su frontera, con el grosor de siempre).
 *
 * Las fronteras son las vigentes en la fecha de la elección (`entidad_frontera`, preferida la que
 * cargó la propia elección), simplificadas con la tolerancia de siempre: la de los municipios de
 * toda España en unas municipales (sus 8.121 circunscripciones), 0,002 en el resto. Una elección que no
 * existe o en borrador: 404.
 *
 * Y (fase 5, P9b, API-93) de dónde salen esas fronteras (`procedenciaCircunscripciones`, el gancho de
 * fuente de la cartografía que registra el módulo en `FUENTES_CARTOGRAFIA`): `/api/procedencia?kind=geom`
 * la pide sin saber de qué dominio es. Acredita, como hoy, la fuente con más fronteras vigentes en la
 * fecha de la elección (`getFuenteGeomCircunscripcion`), no la de las que elige este lector: en las
 * generales del PC son tres fuentes empatadas a 52 (hoy sale la del IGN) y el lector dibuja las de
 * geoBoundaries. Acreditar las servidas cambiaría ese texto: lo decide el dueño.
 */
import { sql } from "@/lib/db";
import { leerClave } from "@/lib/core/clave";
import { JURISDICCION_MUNICIPALES, jurisdiccionDe } from "@/lib/core/eleccion";
import { getEleccion, getFuenteGeomCircunscripcion } from "@/lib/queries";
import type { FuenteDeCartografia, LectorCartografia, PeticionCartografia } from "@/lib/dominios/servidor";
import type { ResultadoGeom } from "@/lib/territorios/geometria";
import type { Eleccion, FuenteDataset } from "@/lib/types";
import {
  CARTOGRAFIA_ELECTORAL,
  NIVEL_CONTENEDORAS_ELECTORAL,
  NIVEL_UNIDADES_ELECTORAL,
  leerCartografiaElectoral,
} from "../cartografia";

const fallo = (estado: 400 | 404, error: string, mensaje: string): ResultadoGeom => ({ ok: false, estado, error, mensaje });

/** La tolerancia de las circunscripciones de una elección (ver la cabecera). */
export const toleranciaCircunscripciones = (e: Pick<Eleccion, "jurisdiccion_id">): number =>
  jurisdiccionDe(e) === JURISDICCION_MUNICIPALES ? 0.01 : 0.002;

/**
 * ¿Nombra `ambito` (un token) el país de la elección? Por su clave (`id:N`) o por su ISO-3 o ISO-2
 * con cualquier prefijo (`pais:DEU`, `iso_3166_1_alpha3:DEU`). Sin ámbito, sí: el de la elección. Pura.
 */
export function ambitoEsElPaisDe(
  ambito: string | null,
  e: { pais_clave?: string | null; pais_iso3?: string | null; pais?: string | null },
): boolean {
  if (ambito === null) return true;
  const c = leerClave(ambito);
  if (!c) return false;
  if ("id" in c) return e.pais_clave === c.clave;
  return [e.pais_iso3, e.pais].some((x) => !!x && x.toUpperCase() === c.codigo.toUpperCase());
}

/** Una unidad de un nivel de la cartografía, con su contorno ya en GeoJSON. */
interface FilaCircunscripcion {
  entidad_id: number;
  clave: string;
  nombre: string;
  padre: string | null;
  n_hijos: number;
  geojson: string;
}

/**
 * Las unidades de un nivel (`unidades` o `contenedoras`) de la elección y el tier, en el orden de su
 * código, con su contorno (solo las que lo tienen en la fecha de la elección).
 */
function leerNivel(eleccionId: string, tier: number, nivel: "unidades" | "contenedoras", tolerancia: number) {
  return sql<FilaCircunscripcion[]>`
    WITH e AS (
      SELECT id, fecha FROM elections.eleccion WHERE id = ${eleccionId} AND deleted_at IS NULL
    ),
    -- Las del tier que no contienen a otra del mismo tier.
    unidades AS (
      SELECT ci.entidad_id, ci.esquema
        FROM elections.circunscripcion ci
       WHERE ci.eleccion_id = ${eleccionId} AND ci.tier = ${tier}
         AND NOT EXISTS (
           SELECT 1 FROM geo.entidad_jerarquia j
             JOIN elections.circunscripcion h
               ON h.entidad_id = j.hijo_id AND h.eleccion_id = ci.eleccion_id AND h.tier = ci.tier
            WHERE j.padre_id = ci.entidad_id AND j.tipo = 'contiene')
    ),
    -- La que contiene a cada una, de la elección y del tier más alto.
    con_padre AS (
      SELECT u.entidad_id, u.esquema, p.entidad_id AS padre_id, p.esquema AS padre_esquema
        FROM unidades u
        LEFT JOIN LATERAL (
          SELECT c.entidad_id, c.esquema
            FROM geo.entidad_jerarquia j
            JOIN elections.circunscripcion c ON c.entidad_id = j.padre_id AND c.eleccion_id = ${eleccionId}
           WHERE j.hijo_id = u.entidad_id AND j.tipo = 'contiene'
           ORDER BY c.tier DESC
           LIMIT 1
        ) p ON true
    ),
    nivel AS (
      ${
        nivel === "unidades"
          ? sql`SELECT entidad_id, esquema, padre_id, padre_esquema, 0 AS n_hijos FROM con_padre`
          : sql`SELECT padre_id AS entidad_id, padre_esquema AS esquema, NULL::bigint AS padre_id,
                       NULL::text AS padre_esquema, count(*)::int AS n_hijos
                  FROM con_padre WHERE padre_id IS NOT NULL
                 GROUP BY padre_id, padre_esquema`
      }
    ),
    claves AS (
      SELECT n.*,
             COALESCE((SELECT c.codigo FROM geo.entidad_codigo c
                        WHERE c.entidad_id = n.entidad_id AND c.esquema = n.esquema
                        ORDER BY c.primario DESC LIMIT 1), n.entidad_id::text) AS clave,
             CASE WHEN n.padre_id IS NULL THEN NULL
                  ELSE COALESCE((SELECT c.codigo FROM geo.entidad_codigo c
                                  WHERE c.entidad_id = n.padre_id AND c.esquema = n.padre_esquema
                                  ORDER BY c.primario DESC LIMIT 1), n.padre_id::text) END AS padre
        FROM nivel n
    )
    SELECT k.entidad_id::int AS entidad_id, k.clave, en.nombre, k.padre, k.n_hijos,
           ST_AsGeoJSON(ST_SimplifyPreserveTopology(COALESCE(f.geom_simple, f.geom), ${tolerancia}::float), 6) AS geojson
      FROM claves k
      CROSS JOIN e
      JOIN geo.entidad en ON en.id = k.entidad_id
      JOIN LATERAL (
        SELECT fr.geom, fr.geom_simple
          FROM geo.entidad_frontera fr
         WHERE fr.entidad_id = k.entidad_id
           AND fr.vigencia @> e.fecha
           AND GeometryType(fr.geom) = 'MULTIPOLYGON'
         ORDER BY (fr.origen_modelo = 'elections.circunscripcion') DESC, fr.id DESC
         LIMIT 1
      ) f ON true
     ORDER BY k.clave, k.entidad_id
  `;
}

/** La colección de la forma general (`lib/territorios/geometria.ts`), como texto. */
export function coleccionCircunscripciones(
  id: string,
  nivel: string,
  tolerancia: number,
  filas: readonly FilaCircunscripcion[],
): string {
  const features = filas.map((u) => {
    const props = { clave: u.clave, nombre: u.nombre, codigo: null, esquema: null, padre: u.padre, nHijos: u.n_hijos, profundidad: null };
    return `{"type":"Feature","id":${JSON.stringify(u.entidad_id)},"properties":${JSON.stringify(props)},"geometry":${u.geojson}}`;
  });
  return (
    `{"type":"FeatureCollection","cartografia":${JSON.stringify({ id, conFecha: false })},` +
    `"nivel":${JSON.stringify(nivel)},"tolerancia":${JSON.stringify(tolerancia)},"features":[${features.join(",")}]}`
  );
}

/** El lector que registra el módulo (`lib/dominios/servidor.ts`). */
export const leerCartografiaCircunscripciones: LectorCartografia = async (p: PeticionCartografia) => {
  const cart = leerCartografiaElectoral(p.cartografia);
  if (!cart) return fallo(400, "bad_request", `cartografía desconocida: ${p.cartografia}`);
  if (p.padre !== null || p.bbox !== null || p.fecha !== null) {
    return fallo(400, "bad_request", `la cartografía ${p.cartografia} solo sirve las circunscripciones de su país: sin padre, bbox ni fecha`);
  }
  const nivel = p.nivel === null ? NIVEL_UNIDADES_ELECTORAL : String(p.nivel);
  if (nivel !== NIVEL_UNIDADES_ELECTORAL && nivel !== NIVEL_CONTENEDORAS_ELECTORAL) {
    return fallo(400, "bad_request", `la cartografía ${p.cartografia} no tiene el nivel ${nivel}`);
  }
  // Tiene que existir y estar publicada (`getEleccion` no sirve borradores): las fronteras de una
  // elección en borrador dirían que existe.
  const e = await getEleccion(cart.eleccionId);
  if (!e) return fallo(404, "not_found", `elección no encontrada: ${cart.eleccionId}`);
  if (!ambitoEsElPaisDe(p.ambito, e)) {
    return fallo(400, "bad_request", `el ámbito ${p.ambito} no es el país de la elección ${cart.eleccionId}`);
  }
  const tolerancia = toleranciaCircunscripciones(e);
  const filas = await leerNivel(cart.eleccionId, cart.tier, nivel === NIVEL_UNIDADES_ELECTORAL ? "unidades" : "contenedoras", tolerancia);
  return {
    ok: true,
    noComercial: false,
    vacia: filas.length === 0,
    fc: coleccionCircunscripciones(p.cartografia, nivel, tolerancia, filas),
  };
};

/**
 * EL GANCHO DE FUENTE de la cartografía electoral (API-93): `/api/procedencia?kind=geom&nivel=<el de la
 * cartografía>&eleccion=<id>` acredita las fronteras de las circunscripciones de esa elección (ver la
 * cabecera). Sin elección no hay qué acreditar: 400, con el texto de siempre. `leer`, para los tests.
 */
export function crearProcedenciaCircunscripciones(
  leer: (eleccionId: string) => Promise<FuenteDataset | null> = (id) => getFuenteGeomCircunscripcion(id),
): FuenteDeCartografia {
  return {
    nivel: CARTOGRAFIA_ELECTORAL.nivel,
    async fuente(parametros) {
      const eleccion = parametros.eleccion;
      if (!eleccion) return { ok: false, mensaje: `eleccion requerida con nivel=${CARTOGRAFIA_ELECTORAL.nivel}` };
      return { ok: true, fuente: await leer(eleccion) };
    },
  };
}

/** El que registra el módulo (`lib/dominios/servidor.ts`). */
export const procedenciaCircunscripciones: FuenteDeCartografia = crearProcedenciaCircunscripciones();
