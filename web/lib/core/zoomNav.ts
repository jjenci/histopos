// ─────────────────────────────────────────────────────────────────────────────
// Navegación por zoom = nivel de detalle (LOD) por encuadre, como un mapa normal: al acercarse, lo que
// se está mirando gana detalle (las unidades visibles se despliegan en sus hijas y, más cerca, en sus
// nietas); al alejarse, se agrupan en su padre.
//
// No es un «drill» a una unidad: es una banda de detalle en función del zoom, que se materializa
// reutilizando la frontera de detalle (`expandidas`/`colapsadas`) más una capa cargada por el bbox del
// encuadre. Aquí solo viven las funciones PURAS (el plan de la vista, la banda de un zoom y la frontera
// que le toca); el mapa reporta el zoom y lo que tiene pintado, y `MapCanvas` fija la frontera.
//
// GENÉRICA (generalización, fase 3, C11, plan § B.4): vale en cualquier vista de un país o de algo
// dentro de él cuyo nivel `k` tenga un nivel por debajo. Los umbrales son los zooms de los niveles
// servidos (`zoom_min` de `geo.nivel_local`, por `/api/ubicaciones`; sin él, el de su lado, plan § B.3:
// `zoomNivel` en `./resolucion`):
//   · por debajo de z_k, agrupada en su padre (si la vista sabe agrupar en él: `padreAgrupable`);
//   · desde z_{k+1}, las unidades visibles desplegadas en sus hijas;
//   · desde z_{k+2}, además las hijas visibles desplegadas en las nietas;
//   · el nivel de las hijas o de las nietas que pasa del tope de una petición (`TOPE_UNIDADES`) no se
//     despliega por padres: se carga por el bbox del encuadre (`porBbox`), una petición por pantalla.
// España por provincias con el IGN (5 / 7,2 / 10, y las secciones por encima del tope) es lo de siempre:
// comunidades por debajo de 5, provincias, municipios desde 7,2 y secciones por bbox desde 10.
//
// ANCLA AL ENCUADRE. El zoom al que la vista encuadra su ámbito puede caer ya en la banda de sus hijas:
// España por comunidades encuadra a ~5,8 con el mapa a pantalla completa en 1440 px, ya en la banda de
// las provincias (5); Bretaña por departamentos, a ~8,5, más hondo que sus distritos (6,4). Sin ancla,
// la vista que se pide se desplegaría al primer movimiento. Por eso, si el encuadre cae ya en la banda de
// las hijas, los umbrales de despliegue se corren hasta medio zoom por encima de él. El de agrupar no se
// corre: es el de siempre de España por provincias (con el mapa pequeño, encuadrada por debajo de 5, se
// agrupa en comunidades al primer movimiento, como hoy), la única vista con navegación que agrupa.
// ─────────────────────────────────────────────────────────────────────────────

import { esVirtual } from "./ambito";
import { acotarBbox, roundBbox, type BBox } from "./bbox";
import { esClaveEntidad } from "./clave";
import { claveProfunda } from "./frontera";
import { TOPE_UNIDADES, ladoNivel, zoomNivel } from "./resolucion";

/** Lo que dice `/api/ubicaciones` de un nivel bajo su país (`NivelUbicaciones`) y el zoom lee. */
export interface DatosNivelZoom {
  zoomMin: number | null;
  areaKm2: number | null;
  nUnidades: number | null;
}

/** El zoom desde el que se enseña un nivel: su `zoom_min` o, sin él, el de su lado (plan § B.3). */
export function zoomDelNivel(d: DatosNivelZoom | null | undefined): number | null {
  if (!d) return null;
  return zoomNivel({ zoomMin: d.zoomMin, lado: ladoNivel(d.areaKm2, d.nUnidades) });
}

/** Medio zoom: lo que el ancla deja entre el encuadre y el umbral que corre. */
export const MARGEN_ANCLA = 0.5;

/**
 * La banda de detalle, relativa al nivel de la vista: −1 agrupada en su padre, 0 la vista, 1 sus hijas
 * desplegadas, 2 además las nietas.
 */
export type BandaZoom = -1 | 0 | 1 | 2;

/** La navegación por zoom de una vista: sus niveles y los zooms que la cambian de banda. */
export interface PlanZoom {
  /** El nivel de la vista (k). */
  nivel: string;
  /** El nivel en que se agrupa (k−1), o `null` si la vista no agrupa. */
  padre: string | null;
  /** Por debajo de este zoom, agrupada en `padre` (`null`: no se agrupa). */
  agrupar: number | null;
  /** El nivel de las hijas (k+1), o `null`. */
  hijas: string | null;
  /**
   * Desde este zoom, las hijas (`null`: no se despliega). En una vista por el encuadre (`porBbox` es la
   * vista misma), desde él, sus unidades de la pantalla.
   */
  desplegar: number | null;
  /** El nivel de las nietas (k+2), o `null`. */
  nietas: string | null;
  /** Desde este zoom, las nietas (`null`: no se baja tanto). */
  nietasDesde: number | null;
  /**
   * El nivel que se carga por el bbox del encuadre: el de las hijas o el de las nietas, el que pasa del
   * tope; o la vista misma, si no cabe ni por padres (fase 3, C9g); o `null`.
   */
  porBbox: string | null;
  /** El lado típico (grados) de `porBbox`: de él salen la rejilla y el recorte del bbox. */
  ladoBbox: number | null;
}

/**
 * ¿Pasa un nivel del tope de una petición? Entonces no se despliega por padres (cientos de peticiones
 * o una enorme), sino por el bbox del encuadre. Sin recuento, no.
 */
const pasaDelTope = (n: number | null | undefined) => n != null && n > TOPE_UNIDADES;

/**
 * El nivel que la vista carga por el bbox del encuadre: el de sus hijas si pasa del tope y, si no, el de
 * sus nietas si pasa; `null` si ninguno. Es la misma regla para el plan (`planZoom`) y para el punto
 * único, que sabe por ella qué capa pedir con el `viewportBbox` del store. Pura.
 */
export function nivelPorBbox(
  hijas: string | null,
  nietas: string | null,
  nUnidades: (nivel: string) => number | null | undefined,
): string | null {
  if (hijas && pasaDelTope(nUnidades(hijas))) return hijas;
  if (hijas && nietas && pasaDelTope(nUnidades(nietas))) return nietas;
  return null;
}

/**
 * El plan de la navegación por zoom de una vista, o `null` si no tiene nada que hacer (ni padre en que
 * agruparse ni hijas en que desplegarse, o ningún zoom conocido). `datos` da lo que sirve
 * `/api/ubicaciones` de cada nivel bajo el país de la vista. Pura.
 *
 * `porEncuadre`: el nivel de la vista no cabe ni por padres bajo su ámbito (`modoDePeticion` «excede»:
 * las aldeas de la India). Entonces el plan es solo ése: desde el zoom del nivel (`zoomDelNivel`, el mismo
 * desde el que la navegación lo enseñaría como hijas) se piden sus unidades por el bbox del encuadre;
 * por debajo, el aviso. Una pantalla de 1.440 px a ese zoom son ~1,1° de ancho (las aldeas de la India,
 * 0,8 grados² en 3–7 s en frío y < 1 s en caliente); medio zoom más abajo, el recorte máximo (1,8°), de
 * 10 a 28 s en frío (fase 3, C9g).
 */
export function planZoom(args: {
  nivel: string;
  padre: string | null;
  hijas: string | null;
  nietas: string | null;
  datos: (nivel: string) => DatosNivelZoom | null;
  porEncuadre?: boolean;
}): PlanZoom | null {
  const { nivel, padre, hijas } = args;
  if (args.porEncuadre) {
    const desde = zoomDelNivel(args.datos(nivel));
    const lado = ladoDelNivel(args.datos(nivel));
    if (desde === null || lado === null) return null;
    return {
      nivel, padre: null, agrupar: null, hijas: null, desplegar: desde, nietas: null, nietasDesde: null,
      porBbox: nivel, ladoBbox: lado,
    };
  }
  const zk = zoomDelNivel(args.datos(nivel));
  const zHijas = hijas ? zoomDelNivel(args.datos(hijas)) : null;
  const porBbox = nivelPorBbox(hijas, args.nietas, (n) => args.datos(n)?.nUnidades);
  // Con las hijas por bbox no se baja más: una sola capa por pantalla.
  const nietas = porBbox !== null && porBbox === hijas ? null : args.nietas;
  const zNietas = nietas ? zoomDelNivel(args.datos(nietas)) : null;
  const agrupar = padre && zk !== null ? zk : null;
  // Los umbrales no retroceden: un nivel más hondo nunca se enseña antes que el de encima.
  const desplegar = hijas && zHijas !== null ? Math.max(zHijas, agrupar ?? -Infinity) : null;
  const nietasDesde = desplegar !== null && zNietas !== null ? Math.max(zNietas, desplegar) : null;
  if (agrupar === null && desplegar === null) return null;
  return {
    nivel,
    padre: agrupar !== null ? padre : null,
    agrupar,
    hijas: desplegar !== null ? hijas : null,
    desplegar,
    nietas: nietasDesde !== null ? nietas : null,
    nietasDesde,
    porBbox: porBbox !== null && (porBbox === hijas ? desplegar !== null : nietasDesde !== null) ? porBbox : null,
    ladoBbox: porBbox !== null ? ladoDelNivel(args.datos(porBbox)) : null,
  };
}

/** El lado típico de un nivel en grados (`ladoNivel`), o `null`. */
function ladoDelNivel(d: DatosNivelZoom | null): number | null {
  return d ? ladoNivel(d.areaKm2, d.nUnidades) : null;
}

/**
 * El plan con los umbrales de despliegue corridos para que el zoom de encuadre (`zoomEncuadre`, el de la
 * cámara al encuadrar el ámbito) no despliegue ya la vista (ver «Ancla» en la cabecera). Sin zoom de
 * encuadre, o con él por debajo del de desplegar, el mismo plan. Pura.
 */
export function anclarAlEncuadre(plan: PlanZoom, zoomEncuadre: number | null | undefined): PlanZoom {
  if (zoomEncuadre == null || !Number.isFinite(zoomEncuadre)) return plan;
  if (plan.desplegar === null || zoomEncuadre < plan.desplegar) return plan;
  const corrimiento = zoomEncuadre + MARGEN_ANCLA - plan.desplegar;
  return {
    ...plan,
    desplegar: plan.desplegar + corrimiento,
    nietasDesde: plan.nietasDesde !== null ? plan.nietasDesde + corrimiento : null,
  };
}

/** La banda de detalle que corresponde a un zoom en un plan. Pura. */
export function bandaPorZoom(zoom: number, plan: PlanZoom): BandaZoom {
  if (plan.desplegar !== null && zoom >= plan.desplegar) {
    return plan.nietasDesde !== null && zoom >= plan.nietasDesde ? 2 : 1;
  }
  if (plan.agrupar !== null && zoom < plan.agrupar) return -1;
  return 0;
}

/** El nivel que se ve en una banda (el más hondo de los que pinta): el padre, la vista, las hijas, las nietas. */
export function nivelDeBanda(plan: PlanZoom, banda: BandaZoom): string {
  if (banda === -1) return plan.padre ?? plan.nivel;
  if (banda === 1) return plan.hijas ?? plan.nivel;
  if (banda === 2) return plan.nietas ?? plan.hijas ?? plan.nivel;
  return plan.nivel;
}

function uniqSort(codigos: readonly string[]): string[] {
  return [...new Set(codigos)].sort();
}

/**
 * Lo que el mapa ve de una feature pintada: ella y sus antepasados (los que estampa la composición,
 * `ancestros`), de la más honda hacia la vista. `nivel` es el de la feature (`nivel_hijo`) o `null` si
 * es una unidad del nivel de la vista; el último eslabón es la unidad de la vista de la que cuelga.
 */
export type CadenaVisible = ReadonlyArray<{ nivel: string | null; codigo: string }>;

/** Lo que se ve, por niveles: las unidades de la vista y las hijas desplegadas. */
export interface Visibles {
  /** Las unidades de la vista (por su clave, sin repetir). */
  base: string[];
  /** Las hijas desplegadas que se ven (las de `hijas`), por su código tal cual viajan. */
  hijas: string[];
}

/**
 * Las unidades que el mapa ve, por su clave: de cada cadena, su último eslabón (la unidad de la vista);
 * las que son hijas del plan, aparte. `claveDe` traduce un código que no es una clave (lo que no lo es,
 * igual); una VIRTUAL solo si es una unidad del escenario de la vista (`delEscenario`): un `VIR:` de otro
 * nivel puede colarse como eslabón. Los agregados (`AGG:`) y las fusiones no son unidades de la vista.
 * Pura.
 */
export function unidadesVisibles(
  cadenas: readonly CadenaVisible[],
  hijas: string | null,
  claveDe: (codigo: string) => string | null,
  delEscenario: ReadonlySet<string>,
): Visibles {
  const base = new Set<string>();
  const deHijas = new Set<string>();
  const vale = (c: string) => esClaveEntidad(c) || (esVirtual(c) && delEscenario.has(c));
  for (const cadena of cadenas) {
    const ultimo = cadena.at(-1);
    if (!ultimo) continue;
    const c = claveDe(ultimo.codigo) ?? ultimo.codigo;
    if (vale(c)) base.add(c);
    if (hijas === null) continue;
    for (const e of cadena) if (e.nivel === hijas && (esClaveEntidad(e.codigo) || esVirtual(e.codigo))) deHijas.add(e.codigo);
  }
  return { base: [...base], hijas: [...deHijas] };
}

/** Frontera de detalle (niveles mixtos) deseada para una banda. */
export interface FronteraDeseada {
  /** Unidades desplegadas: las de la vista (su clave) y las hijas (`claveProfunda`). */
  expandidas: string[];
  /** Unidades del nivel padre agrupadas. */
  colapsadas: string[];
}

/**
 * La frontera de detalle que corresponde a una banda:
 * - `−1`: se agrupan todas las unidades del padre (`padres`);
 * - `0`: frontera vacía (la vista homogénea);
 * - `1`: se despliegan las unidades visibles de la vista (salvo que sus hijas vayan por bbox: entonces
 *   las pone la capa del encuadre);
 * - `2`: además, las hijas visibles en sus nietas (salvo que las nietas vayan por bbox).
 *
 * Arrays ordenados y sin duplicados, para comparar por igualdad y no disparar actualizaciones de estado
 * redundantes. Pura.
 */
export function fronteraPorBanda(
  banda: BandaZoom,
  plan: PlanZoom,
  visibles: Visibles,
  padres: readonly string[],
): FronteraDeseada {
  if (banda === -1) return { expandidas: [], colapsadas: uniqSort(padres) };
  if (banda === 0 || plan.hijas === null) return { expandidas: [], colapsadas: [] };
  const expandidas: string[] = [];
  if (plan.porBbox !== plan.hijas) expandidas.push(...visibles.base);
  if (banda === 2 && plan.nietas !== null && plan.porBbox === null) {
    expandidas.push(...visibles.hijas.map((c) => claveProfunda(plan.hijas!, c)));
  }
  return { expandidas: uniqSort(expandidas), colapsadas: [] };
}

/** Pasos de rejilla (grados) a los que se redondea el bbox de la capa del encuadre. */
const REJILLAS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10] as const;

/**
 * El paso de rejilla del bbox de un nivel: el primero de `REJILLAS` que no baja de su lado típico
 * (las secciones de España, de 0,033°, van a 0,05). Paneos dentro de la misma celda reutilizan la
 * caché y no recomponen. Pura.
 */
export function rejillaBbox(lado: number): number {
  return REJILLAS.find((r) => r >= lado) ?? REJILLAS[REJILLAS.length - 1];
}

/**
 * El lado máximo del bbox de un nivel: en él caben como mucho la mitad de las unidades del tope del
 * servidor (`bboxExcesivo`). El mapa inclinado devuelve un `getBounds()` que llega al horizonte: se
 * recorta alrededor del centro antes de redondear. Pura.
 */
export function ladoMaxBbox(lado: number): number {
  return lado * Math.sqrt(TOPE_UNIDADES / 2);
}

/**
 * El bbox de la capa del encuadre en una banda, o `null` si la banda no carga nada por bbox: el
 * encuadre recortado y redondeado hacia fuera a la rejilla del nivel. Pura.
 */
export function bboxDeLaBanda(banda: BandaZoom, plan: PlanZoom, bounds: BBox): BBox | null {
  if (plan.porBbox === null || plan.ladoBbox === null) return null;
  // La vista misma (un nivel que no cabe ni por padres) o sus hijas, desde que se despliega; las nietas, en la banda 2.
  const toca = plan.porBbox === plan.nivel || plan.porBbox === plan.hijas ? banda >= 1 : banda === 2;
  if (!toca) return null;
  return roundBbox(acotarBbox(bounds, ladoMaxBbox(plan.ladoBbox)), rejillaBbox(plan.ladoBbox));
}

/** Igualdad de dos conjuntos de códigos ya ordenados (uniqSort). */
export function mismosCodigos(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((c, i) => c === b[i]);
}
