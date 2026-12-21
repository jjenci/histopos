/**
 * El mapa base con los colores del tema (docs/diseno-producto.md §4.2).
 *
 * El mapa base es Positron (OpenFreeMap), que es claro y no sabe nada del tema: en oscuro el
 * mapa era un rectángulo claro con los datos encima. `tintarEstiloBase(map, tokens)` lo repinta:
 *
 * - En OSCURO, cada capa del mapa base toma un token, por tipo e id (`tinteOscuro`).
 * - En CLARO, cada propiedad que el tinte tocó vuelve al valor que traía Positron, guardado la
 *   primera vez que se tocó. Así, ir a oscuro y volver deja el mapa exactamente como estaba, y
 *   un mapa que nace en claro no recibe ni una escritura.
 *
 * Solo `setPaintProperty` sobre capas que ya existen: nunca `setStyle`, `addLayer` ni
 * `removeLayer`. Un `setStyle` concurrente con un `setPaintProperty` hacía reventar a MapLibre
 * en `updateTransitions`, y lo que no le vale lo descarta en silencio. Es idempotente: un valor
 * igual al vigente ni se manda. Quien lo llama decide cuándo es seguro (estilo cargado).
 *
 * Qué capas son del mapa base es una lista POSITIVA, por estructura y no por nombre: la capa
 * `background` y las capas de teselas vectoriales (las que llevan `source-layer`). Todo lo que
 * añade la app va sobre fuentes GeoJSON y nunca lleva `source-layer`, así que queda fuera sin
 * tener que enumerarlo, también las capas que añadan PR futuros. Los prefijos de
 * `PREFIJOS_CAPAS_PROPIAS` son una segunda guarda, por si algún día la app sirve teselas
 * vectoriales propias.
 */
import type { Map as MapaMapLibre } from "maplibre-gl";
import { CAPA_FONDO_RESERVA } from "./estilo";
import type { TokensMapa } from "./tokensMapa";

/** Prefijos de las capas que añade la app (`components/ElectionMap.tsx`). El tinte no las toca nunca. */
export const PREFIJOS_CAPAS_PROPIAS: readonly string[] = [
  // La geografía que la app AÑADE al mapa base (`lib/map/geografiaBase.ts`): lleva
  // `source-layer`, pero la pinta con tokens en los dos temas `pintarGeografiaBase`.
  "base-",
  "ambitos-",
  "world-",
  "group-",
  "grupo-",
  "padres-",
  "asentamientos-",
];

/** Opacidad de carreteras, vías y límites del mapa base en oscuro: son contexto, no dato. */
export const OPACIDAD_LINEAS_BASE = 0.5;

/** Lo que este módulo lee de una capa de `map.getStyle().layers`. */
export interface CapaEstilo {
  id: string;
  type: string;
  "source-layer"?: string;
  paint?: Record<string, unknown>;
}

/** Si la capa es del mapa base (y el tinte puede tocarla). Ver la cabecera. */
export function esCapaBase(capa: CapaEstilo): boolean {
  if (PREFIJOS_CAPAS_PROPIAS.some((p) => capa.id.startsWith(p))) return false;
  return capa.type === "background" || typeof capa["source-layer"] === "string";
}

const AGUA = /water/;

/**
 * El `paint` que pone el tema oscuro en una capa del mapa base, o `null` si no la toca.
 *
 * En Positron el `background` es la TIERRA y el mar son los polígonos de `water`. El mar toma
 * `--map-fondo`, el lienzo del shell, y la tierra `--map-fuera`, el territorio de contexto,
 * como dice §4.2. La tierra queda por encima del mar, igual que en Positron claro.
 * - `background` → `--map-fuera`.
 * - `fill` con `water` en el id (mar, lagos) → `--map-fondo`. `line` con `water` (ríos) → también.
 * - El resto de `fill` (landcover, landuse, park, building…) → `--map-fuera`: tierra, sin manchas
 *   claras. Si trae contorno (`fill-outline-color`, edificios), `--border`.
 * - El resto de `line` (carreteras, vías, límites) → `--border` a `OPACIDAD_LINEAS_BASE`.
 * - `symbol` → texto `--fg-subtle` con halo `--surface-0`. Se salta los que no traen color de
 *   texto: los escudos de carretera, cuyo texto negro va sobre su propio icono claro.
 */
export function tinteOscuro(capa: CapaEstilo, t: TokensMapa): Record<string, unknown> | null {
  switch (capa.type) {
    case "background":
      return { "background-color": t.fuera };
    case "fill":
      if (AGUA.test(capa.id)) return { "fill-color": t.fondo };
      return capa.paint?.["fill-outline-color"] === undefined
        ? { "fill-color": t.fuera }
        : { "fill-color": t.fuera, "fill-outline-color": t.border };
    case "line":
      if (AGUA.test(capa.id)) return { "line-color": t.fondo };
      return { "line-color": t.border, "line-opacity": OPACIDAD_LINEAS_BASE };
    case "symbol":
      if (capa.paint?.["text-color"] === undefined) return null;
      return { "text-color": t.fgSubtle, "text-halo-color": t.surface0 };
    default:
      return null;
  }
}

/** Lo que traía una propiedad antes del primer tinte (`original`) y lo último que puso este (`puesto`). */
interface Toque {
  original: unknown;
  puesto: unknown;
}

/** Por mapa: `JSON.stringify([capa, propiedad])` → su toque. */
const toques = new WeakMap<object, Map<string, Toque>>();

const iguales = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * Pone el tema `t` en el mapa base de `map` (ver la cabecera). El fondo del estilo de reserva
 * no es tierra sino «fuera de geometría»: sigue a `--map-fondo` en los dos temas.
 */
export function tintarEstiloBase(map: MapaMapLibre, t: TokensMapa): void {
  const capas = (map.getStyle()?.layers ?? []) as unknown as CapaEstilo[];
  let registro = toques.get(map);
  if (!registro) {
    registro = new Map();
    toques.set(map, registro);
  }
  for (const capa of capas) {
    if (!esCapaBase(capa)) continue;
    if (capa.id === CAPA_FONDO_RESERVA) {
      if (!iguales(map.getPaintProperty(capa.id, "background-color"), t.fondo)) {
        map.setPaintProperty(capa.id, "background-color", t.fondo);
      }
      continue;
    }
    // Qué propiedades toca el tinte no depende del tema; en claro se usa para deshacerlas.
    const tinte = tinteOscuro(capa, t);
    if (!tinte) continue;
    for (const [prop, valor] of Object.entries(tinte)) {
      const clave = JSON.stringify([capa.id, prop]);
      const actual = map.getPaintProperty(capa.id, prop);
      let toque = registro.get(clave);
      // Ni lo que puso el tinte ni lo que traía: es otra capa con el mismo id (un estilo nuevo).
      // Su valor de ahora pasa a ser el original.
      if (toque && !iguales(actual, toque.puesto) && !iguales(actual, toque.original)) {
        registro.delete(clave);
        toque = undefined;
      }
      if (t.tema === "oscuro") {
        if (!toque) registro.set(clave, { original: actual, puesto: valor });
        else toque.puesto = valor;
        if (!iguales(actual, valor)) map.setPaintProperty(capa.id, prop, valor as never);
      } else if (toque && !iguales(actual, toque.original)) {
        // `undefined` (Positron no la fijaba) devuelve la propiedad a su valor por defecto.
        map.setPaintProperty(capa.id, prop, toque.original as never);
      }
    }
  }
}
