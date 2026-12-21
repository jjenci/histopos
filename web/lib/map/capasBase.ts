/**
 * Qué se VE del mapa base: la geografía siempre; lo humano de hoy, a elección.
 *
 * El mapa base (Positron + `geografiaBase.ts`) mezcla dos cosas: la geografía (tierra,
 * agua, ríos, relieve, vegetación) y lo que el ser humano ha puesto ENCIMA HOY: fronteras
 * y nombres de países, ciudades y núcleos, carreteras y vías. Lo segundo es contexto útil
 * para el presente y anacrónico en un mapa histórico (1914 con las autovías de 2026).
 *
 * Cada capa del mapa base cae en un grupo (`grupoCapaBase`), por ESTRUCTURA (`source-layer`
 * de OpenMapTiles) y no por lista de ids, como `esCapaBase`; así vale también para capas que
 * el proveedor añada mañana. La única excepción son los rótulos de `place`, que comparten
 * `source-layer`: los de país, estado y continente se reconocen por el id (`label_country_*`,
 * `label_state`), porque el filtro por clase no es comparable por texto (el de `label_other`
 * también nombra «country», para excluirlo).
 *
 * `aplicarCapasBase(map, capas)` enciende o apaga cada grupo con `visibility`. Nunca toca
 * la geografía ni reenciende las divisiones administrativas internas, que siguen siempre
 * apagadas (`esFronteraAdministrativaBase`).
 */
import type { Map as MapaMapLibre } from "maplibre-gl";
import { esFronteraAdministrativaBase } from "./estilo";
import { esCapaBase, type CapaEstilo } from "./tinteBase";

/** Lo humano del mapa base que se puede ocultar. `true` = se ve. */
export interface CapasBase {
  /** Fronteras de país (y en disputa) y nombres de países y regiones. */
  fronteras: boolean;
  /** Nombres de ciudades y pueblos, zonas urbanas, edificios, parques, aeropuertos, POI. */
  ciudades: boolean;
  /** Carreteras, calles, vías férreas y sus nombres y escudos. */
  carreteras: boolean;
}

export type GrupoCapaBase = "geografia" | keyof CapasBase;

/** «Actual»: el mapa de hoy, como Positron. */
export const CAPAS_BASE_ACTUAL: CapasBase = Object.freeze({ fronteras: true, ciudades: true, carreteras: true });
/** «Solo geográfico»: sin nada humano. */
export const CAPAS_BASE_GEOGRAFICO: CapasBase = Object.freeze({ fronteras: false, ciudades: false, carreteras: false });

export const GRUPOS_CAPAS_BASE: readonly (keyof CapasBase)[] = ["fronteras", "ciudades", "carreteras"];

export type ModoCapasBase = "actual" | "geografico" | "personalizado";

/** El modo que resume una selección: todo encendido, todo apagado o una mezcla. */
export function modoCapasBase(c: CapasBase): ModoCapasBase {
  const n = GRUPOS_CAPAS_BASE.filter((g) => c[g]).length;
  return n === GRUPOS_CAPAS_BASE.length ? "actual" : n === 0 ? "geografico" : "personalizado";
}

/** Normaliza lo que venga del almacenamiento: cada grupo que falte toma `porDefecto`. */
export function capasBaseDe(raw: unknown, porDefecto: CapasBase): CapasBase {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof CapasBase, unknown>>;
  const valor = (g: keyof CapasBase) => (typeof r[g] === "boolean" ? (r[g] as boolean) : porDefecto[g]);
  return { fronteras: valor("fronteras"), ciudades: valor("ciudades"), carreteras: valor("carreteras") };
}

const CIUDADES = new Set(["landuse", "building", "park", "aeroway", "aerodrome_label", "poi", "housenumber"]);
const CARRETERAS = new Set(["transportation", "transportation_name"]);
const ROTULO_TERRITORIAL = /country|state|continent/;

/** El grupo de una capa del mapa base (ver la cabecera). */
export function grupoCapaBase(capa: Pick<CapaEstilo, "id" | "source-layer">): GrupoCapaBase {
  const sl = capa["source-layer"];
  if (!sl) return "geografia";
  if (sl === "boundary") return "fronteras";
  if (sl === "place") return ROTULO_TERRITORIAL.test(capa.id) ? "fronteras" : "ciudades";
  if (CARRETERAS.has(sl)) return "carreteras";
  if (CIUDADES.has(sl)) return "ciudades";
  return "geografia";
}

/**
 * Enciende o apaga cada grupo humano del mapa base de `map` según `capas`. Idempotente:
 * solo escribe lo que cambia, así que puede llamarse tras cada carga o cambio de estilo.
 * Quien lo llama decide cuándo es seguro (estilo cargado).
 */
export function aplicarCapasBase(map: MapaMapLibre, capas: CapasBase): void {
  for (const capa of (map.getStyle()?.layers ?? []) as unknown as CapaEstilo[]) {
    if (!esCapaBase(capa) || esFronteraAdministrativaBase(capa.id)) continue;
    const grupo = grupoCapaBase(capa);
    if (grupo === "geografia") continue;
    const quiere = capas[grupo] ? "visible" : "none";
    const tiene = map.getLayoutProperty(capa.id, "visibility") ?? "visible";
    if (tiene !== quiere) map.setLayoutProperty(capa.id, "visibility", quiere);
  }
}
