/**
 * Geometría efectiva de un escenario con ubicaciones reasignadas de padre.
 *
 * Reasignar («Segovia pasa de Castilla y León a Madrid») solo existe en el escenario:
 * el servidor sigue sirviendo el contorno original de cada padre. Aquí se corrige en el
 * cliente lo que se pinta, sobre la geometría YA cargada.
 *
 * Regla de dibujo: UNA SOLA feature por padre. Nunca se añade una feature extra con el
 * código del destino: el mapa usa `promoteId: "clave"` y los mapas por código
 * (datos, selección, estado de hover) fundirían dos features con el mismo código en una.
 *
 *   - Si todos los hijos efectivos del padre están cargados, su contorno se RE-DISUELVE
 *     desde ellos (`redisolverPadre`): es el contorno exacto de lo que contiene ahora.
 *   - Si solo está cargada la pieza que entra (el destino se mira a nivel padre y la
 *     pieza viene de otro sitio), se ANEXA al MultiPolygon del destino (`anexarAPadre`).
 *     Es una concatenación, sin operaciones booleanas: el origen se re-disuelve desde
 *     sus hijos restantes, así que la pieza movida ya no está en él y no hay solape.
 *   - Si el padre se queda sin hijos se QUITA (`quitar`), igual que el servidor: una
 *     comunidad vacía desaparece del catálogo, no se pinta como un hueco sin dato.
 *   - Las unidades virtuales se dibujan como una feature disuelta de sus hijos
 *     (`featureVirtual`).
 *
 * Todo lo anterior es el RESPALDO «mientras llega el servidor»: el contorno bueno es el
 * que une PostGIS (`/api/geom/efectiva`, `query/useContornoEfectivo.ts`), y cuando llega
 * entra como `CambioPadre.geometria` (o `geometriaServida` en `featureVirtual`) y manda
 * sobre re-disolver y anexar. El respaldo sigue haciendo falta: la respuesta tarda, puede
 * fallar y no se pide en todos los casos (demasiadas piezas, cartografía histórica).
 *
 * Limitación conocida del respaldo: el polígono del padre que sirve el servidor y los de
 * los hijos se simplifican por separado, así que al anexar o re-disolver pueden quedar
 * costuras finas (rendijas o solapes de píxeles) entre piezas de procedencia distinta, y
 * un destino que anexa conserva la línea vieja con la pieza. Es lo que corrige el
 * contorno servido; mientras tanto se acepta a cambio de no hacer booleanas en cliente.
 *
 * Todo es puro y sin React; se apoya en `contorno.ts` (misma disolución que las fusiones).
 */

import { multiPoligonoDeFeatures, poligonoDeFeatures } from "@/lib/core/contorno";
import type { GeoFeatureCollection, UbicacionVirtual } from "@/lib/types";

type GeoFeature = GeoFeatureCollection["features"][number];

/** Disuelve; si la topología no cierra, cae a los polígonos concatenados (con costuras
 *  dibujadas, pero nunca una pieza rota). `null` si los hijos no aportan ningún polígono. */
function disolverOConcatenar(hijos: GeoFeature[]): GeoJSON.MultiPolygon | null {
  const disuelto = poligonoDeFeatures(hijos);
  if (disuelto) return disuelto;
  const concatenado = multiPoligonoDeFeatures(hijos);
  return concatenado.coordinates.length === 0 ? null : concatenado;
}

/** Contorno del padre re-disuelto desde sus hijos efectivos; conserva id/properties del
 *  padre. `null` si no hay hijos con geometría. */
export function redisolverPadre(padre: GeoFeature, hijos: GeoFeature[]): GeoFeature | null {
  if (hijos.length === 0) return null;
  const geometry = disolverOConcatenar(hijos);
  if (!geometry) return null;
  return { ...padre, geometry };
}

/** El padre con los polígonos de `piezas` anexados a su MultiPolygon (concatenación, sin
 *  booleanas); conserva id/properties. */
export function anexarAPadre(padre: GeoFeature, piezas: GeoFeature[]): GeoFeature {
  return { ...padre, geometry: multiPoligonoDeFeatures([padre, ...piezas]) };
}

/** Feature de una unidad virtual: `clave = codigoRender` (lo decide el llamante:
 *  `VIR:id` o `AGG:<nivel>:VIR:id`), `nombre = v.label`, geometría disuelta de `hijos`. `null` si
 *  ningún hijo tiene geometría.
 *
 *  `geometriaServida` (el contorno unido en el servidor) manda sobre los hijos: con ella
 *  no se disuelve nada, y `null` (el servidor dice que no queda nada) es «sin feature».
 *  `undefined` = aún no ha llegado: se disuelven los hijos. */
export function featureVirtual(
  v: UbicacionVirtual,
  codigoRender: string,
  hijos: GeoFeature[],
  geometriaServida?: GeoJSON.MultiPolygon | null,
): GeoFeature | null {
  const geometry = geometriaServida !== undefined ? geometriaServida : disolverOConcatenar(hijos);
  if (!geometry) return null;
  return {
    type: "Feature",
    id: codigoRender,
    properties: { clave: codigoRender, nombre: v.label },
    geometry,
  };
}

/** Cambio que sufre UN padre en esta vista. */
export interface CambioPadre {
  /**
   * Contorno SERVIDO (unido en PostGIS): manda sobre `redisolverCon` y `anexar`, que son
   * el respaldo mientras no llega. `null` = el servidor dice que no le queda nada: se
   * quita, como `quitar`. `undefined` = no hay contorno servido.
   */
  geometria?: GeoJSON.MultiPolygon | null;
  /** Todos sus hijos efectivos están cargados: re-disolver. */
  redisolverCon?: GeoFeature[];
  /** Solo están las piezas que entran: concatenar. */
  anexar?: GeoFeature[];
  /** El padre se queda sin hijos: desaparece, como en el servidor. */
  quitar?: boolean;
}

/**
 * Aplica los cambios a una colección de padres (clave: `properties.clave`) y añade
 * `extras` (features de virtuales) al final. Devuelve el MISMO array si no hay cambios ni
 * extras, para no invalidar memos aguas abajo. Prioridad por padre: `geometria` (la
 * servida; `null` lo quita) > `quitar` > `redisolverCon` > `anexar`. Si un padre tiene
 * `redisolverCon` y la disolución no da geometría, se deja como estaba.
 */
export function geometriaEfectiva(
  padres: GeoFeature[],
  cambios: Map<string, CambioPadre>,
  extras: GeoFeature[] = [],
): GeoFeature[] {
  if (cambios.size === 0 && extras.length === 0) return padres;
  const salida: GeoFeature[] = [];
  for (const padre of padres) {
    const cambio = cambios.get(padre.properties.clave);
    if (!cambio) {
      salida.push(padre);
      continue;
    }
    if (cambio.geometria !== undefined) {
      if (cambio.geometria) salida.push({ ...padre, geometry: cambio.geometria });
      continue;
    }
    if (cambio.quitar) continue;
    if (cambio.redisolverCon) {
      salida.push(redisolverPadre(padre, cambio.redisolverCon) ?? padre);
    } else if (cambio.anexar && cambio.anexar.length > 0) {
      salida.push(anexarAPadre(padre, cambio.anexar));
    } else {
      salida.push(padre);
    }
  }
  return [...salida, ...extras];
}
