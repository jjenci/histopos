// ─────────────────────────────────────────────────────────────────────────────
// Fusión de ubicaciones: N ubicaciones se SUSTITUYEN por una sola, nueva.
//
// Es la tercera función de la familia de `frontera.ts` (`componerFrontera` colapsa una
// unidad en su padre, `inyectarSecciones` cambia municipios por secciones): recibe una
// composición ya hecha —features + items— y devuelve otra, sustituyendo piezas. Pura.
//
// La diferencia con un GRUPO es la razón de ser de esta funcionalidad. Un grupo es una
// lectura SUPERPUESTA: el mapa sigue pintando N unidades con N fronteras y
// `pintarPorGrupo` se limita a teñirlas con el valor del conjunto. Una fusión es una
// UBICACIÓN: sus miembros desaparecen del mapa y en su lugar hay una pieza con código
// propio, así que se puede clicar, inspeccionar, desglosar y listar como una fila más
// en Tabla, Series y Consultas sin que ninguna de esas superficies sepa nada de esto.
//
// ORDEN respecto a los grupos: la fusión se compone ANTES que `pintarPorGrupo`. Un
// grupo que contenga una ubicación ya fusionada simplemente no la encuentra, que es lo
// correcto: la fusión cambió cuáles son las unidades del mapa.
// ─────────────────────────────────────────────────────────────────────────────

import type { GeoFeatureCollection, UbicacionFusionada } from "@/lib/types";
import type { OperacionAgregado } from "./agregado";
import { agregar, fusionCode } from "./ambito";
import { multiPoligonoDeFeatures, poligonoDeFeatures } from "./contorno";
import type { Fila } from "./fila";

type GeoFeature = GeoFeatureCollection["features"][number];

export interface FusionInput<T extends Fila = Fila> {
  features: GeoFeature[];
  items: readonly T[];
}

export interface FusionOutput<T extends Fila = Fila> extends FusionInput<T> {
  items: T[];
  /** Ids de las fusiones que SÍ se han aplicado (ver la regla de «todo o nada»). */
  aplicadas: string[];
}

/** Id sintético de una ubicación fusionada (0 nación, −1 grupo, −2 padre, −3 jerárquico). */
export const ID_FUSION = -4;

/**
 * Sustituye, en una composición ya hecha, los miembros de cada fusión por UNA ubicación
 * nueva con su agregado y su geometría disuelta.
 *
 * Reglas:
 *
 * 1. **Todo o nada.** Una fusión se aplica solo si TODOS sus miembros están presentes.
 *    Si falta alguno —otro nivel pintado, recorte por ámbito, drill— no se aplica y la
 *    base queda intacta: pintar media fusión sería mentir sobre lo que suma la cifra.
 * 2. **Solapamiento**: si dos fusiones comparten miembro gana la primera de la lista;
 *    la segunda no se aplica. Además de resolver el empate de pintado, evita el doble
 *    conteo que la regla «el dato directo gana» previene en el resto de la cadena.
 * 3. El agregado sale de `agregar()`, la MISMA función que compone la nación, las CCAA
 *    y los grupos, con `nivelMiembros` informado para que la ficha salga marcada como
 *    valor reconstruido, con su «N de M» y su linaje.
 * 4. El agregado es el de una unidad territorial (una fusión ES la unidad territorial
 *    ahora: hereda la capacidad de escaños de sus miembros y preserva la Σ, como una CCAA
 *    y no como un grupo). Lo que el escenario le haga encima (`opts.reparto`: el «distrito
 *    único» del electoral) es una operación de su dominio (`OperacionAgregado`), que se
 *    aplica aquí sin saber qué es.
 */
export function fusionarUbicaciones<T extends Fila>(
  base: FusionInput<T>,
  fusiones: readonly UbicacionFusionada[],
  opts: { reparto?: OperacionAgregado | null } = {},
): FusionOutput<T> {
  // Sin fusión que aplicar, la MISMA lista de items (nadie la muta).
  if (fusiones.length === 0) return { ...base, items: base.items as T[], aplicadas: [] };

  const itemsPorCodigo = new Map(base.items.map((it) => [it.clave, it]));
  const featuresPorCodigo = new Map(base.features.map((f) => [f.properties.clave, f]));

  const sustituidos = new Set<string>();
  const aplicadas: string[] = [];
  const nuevosItems: T[] = [];
  const nuevosFeatures: GeoFeature[] = [];

  for (const fusion of fusiones) {
    // Un miembro repetido (un payload importado a mano) se cuenta UNA vez: si no, su
    // dato entraría dos veces en el agregado.
    const codigos = [...new Set(fusion.codigos)];
    if (codigos.length === 0) continue;
    // Regla 2: un miembro ya consumido por una fusión anterior invalida esta.
    if (codigos.some((c) => sustituidos.has(c))) continue;
    // Regla 1: todo o nada.
    const miembros = codigos.map((c) => itemsPorCodigo.get(c));
    if (miembros.some((it) => it === undefined)) continue;

    const compuesto = agregar(miembros as T[], {
      id: ID_FUSION,
      clave: fusionCode(fusion.id),
      nombre: fusion.label,
      nivelMiembros: fusion.nivel,
      nMiembrosTotal: codigos.length,
    });
    if (!compuesto) continue;
    const agregado = opts.reparto ? opts.reparto.sobreAgregado(compuesto, miembros as T[], { conjunto: false }) : compuesto;

    const featuresMiembros = codigos
      .map((c) => featuresPorCodigo.get(c))
      .filter((f): f is GeoFeature => f !== undefined);

    // La geometría solo hace falta si la base la trae (el mapa); Tabla y Series
    // componen sin ella.
    if (base.features.length > 0) {
      if (featuresMiembros.length !== codigos.length) continue;
      nuevosFeatures.push(featureDeFusion(fusion, featuresMiembros));
    }

    for (const c of codigos) sustituidos.add(c);
    nuevosItems.push(agregado);
    aplicadas.push(fusion.id);
  }

  if (aplicadas.length === 0) return { ...base, items: base.items as T[], aplicadas: [] };

  return {
    features: [
      ...base.features.filter((f) => !sustituidos.has(f.properties.clave)),
      ...nuevosFeatures,
    ],
    items: [...base.items.filter((it) => !sustituidos.has(it.clave)), ...nuevosItems],
    aplicadas,
  };
}

/**
 * Feature de la ubicación fusionada: una sola pieza con el perímetro DISUELTO (sin las
 * divisiones interiores entre miembros). Si la disolución no cierra anillos —topología
 * imperfecta de la geometría simplificada— cae a los polígonos de los miembros
 * concatenados: se ve igual de rellena, solo que con las costuras dibujadas. Mejor una
 * pieza con costuras que una pieza rota.
 */
function featureDeFusion(fusion: UbicacionFusionada, miembros: GeoFeature[]): GeoFeature {
  const codigo = fusionCode(fusion.id);
  return {
    type: "Feature",
    id: codigo,
    properties: { clave: codigo, nombre: fusion.label },
    geometry: poligonoDeFeatures(miembros) ?? multiPoligonoDeFeatures(miembros),
  };
}

/**
 * Miembros de una fusión con su dato propio, en el orden en que se añadieron. Gemelo de
 * `selectGroupMembers`: es la ÚNICA vía por la que se resuelven los miembros, para que
 * la lista que se ve y lo que se agregó no puedan divergir.
 *
 * Se resuelve contra los items SIN fusionar: los miembros ya no están en `items`,
 * precisamente porque la fusión los sustituyó. `item: null` = ese miembro no tiene dato
 * en lo que se está mirando ahora.
 */
export function miembrosDeFusion<T extends Fila>(
  fusion: UbicacionFusionada,
  itemsBase: readonly T[],
): Array<{ codigo: string; item: T | null }> {
  const porCodigo = new Map(itemsBase.map((it) => [it.clave, it]));
  return [...new Set(fusion.codigos)].map((codigo) => ({ codigo, item: porCodigo.get(codigo) ?? null }));
}
