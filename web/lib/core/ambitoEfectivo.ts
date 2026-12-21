// ─────────────────────────────────────────────────────────────────────────────
// Qué pedir al servidor para listar los hijos EFECTIVOS de un ámbito.
//
// `/api/geom` y `/api/results` acotan por UN ámbito real y con la FK de la base. Con el
// escenario eso deja de bastar en tres casos:
//
//   · el ámbito es VIRTUAL (`VIR:x`): la BD no lo conoce y mandarlo es un 400. Sus
//     piezas se piden por cada unidad real que ha ENTRADO en él (las provincias de una
//     comunidad virtual, los municipios de una provincia virtual si se piden secciones);
//   · el ámbito es real y ha GANADO unidades de un nivel intermedio (La Rioja con Burgos
//     dentro, pidiendo municipios): la FK no las trae y hay que pedirlas aparte;
//   · el ámbito es real y ha PERDIDO unidades de un nivel intermedio (Castilla y León sin
//     Burgos): la FK sí las trae y hay que quitarlas.
//
// Las piezas del MISMO nivel que lo pedido que han cambiado de padre no son cosa de este
// plan: las trae `useMovidos` desde su origen y las compone `featuresHijosEfectivos`
// (entran si su destino cae dentro del ámbito, salen si no). Tampoco las de niveles más
// finos: una sección que cruza de provincia no cambia la lista de municipios.
//
// Todo sale de las entradas y salidas PROFUNDAS de `Afectados` (diferencia de cadenas
// efectivas), filtradas a los niveles estrictamente entre el ámbito y lo pedido. Las
// claves de caché y las URL las pone el llamante con `ambitoKey`/`ambitoQS` de cada
// `AmbitoRef`, las mismas del drill: entrar después en Burgos no vuelve a pedir nada.
// Nunca sale un `VIR:` hacia el servidor.
//
// Puro y sin React.
// ─────────────────────────────────────────────────────────────────────────────

import type { Miembro, UbicacionVirtual } from "@/lib/types";
import type { AmbitoRef } from "./ambitoPeticion";
import { codigoOficial, esVirtual, idDeVirtual } from "./ambito";
import type { Hierarchy } from "./hierarchy";
import { claveUnidad, type Afectados } from "./reasignacion";

export interface PlanPeticion {
  /**
   * La petición por el propio ámbito (real). `null` si el ámbito es virtual —o no hay
   * ámbito: ver `planPeticionesAmbito`—.
   */
  base: AmbitoRef | null;
  /**
   * Unidades reales de niveles intermedios que han ENTRADO en el ámbito: una petición más
   * por cada una, por su código oficial. Para un ámbito virtual son sus hijos efectivos
   * hasta el primer nivel real (los de las virtuales anidadas incluidos).
   */
  porHijo: AmbitoRef[];
  /**
   * `"nivel:codigo"` (`claveUnidad`) de las unidades de niveles intermedios que han
   * SALIDO del ámbito. Se aplica con `filtrarRespuesta` a TODAS las respuestas (la de base
   * y las de `porHijo`): La Rioja pide Burgos entero, y Treviño, que salió de Burgos hacia
   * Álava, tiene que caerse de esa respuesta.
   */
  excluir: Set<string>;
  /**
   * Ámbito virtual sin ninguna unidad real que pedir: todo lo que la vista enseña son
   * piezas movidas, que trae `useMovidos` (los municipios de una provincia virtual). No
   * hay petición propia que esperar, solo `movidos.listo`.
   */
  deMovidos: boolean;
}

const VACIO: ReadonlySet<string> = new Set();
const SIN_HIJOS: AmbitoRef[] = [];

/**
 * Sin ámbito (toda la vista): `base: null`, sin `porHijo` y sin `deMovidos`. Es el único
 * plan con esa forma, y significa «pide sin ámbito, como siempre». Un ámbito virtual
 * nunca la produce: o tiene `porHijo`, o `deMovidos`.
 */
export const PLAN_SIN_AMBITO: Readonly<PlanPeticion> = Object.freeze({
  base: null,
  porHijo: SIN_HIJOS,
  excluir: VACIO as Set<string>,
  deMovidos: false,
});

/**
 * Los niveles estrictamente entre `nivelAmbito` y `nivelPedido` (subiendo desde lo
 * pedido), o `null` si lo pedido no está por debajo del ámbito.
 */
function nivelesIntermedios(nivelAmbito: string, nivelPedido: string, hierarchy: Hierarchy): Set<string> | null {
  const out = new Set<string>();
  let n = hierarchy.parentLevel(nivelPedido);
  // Tope = número de niveles: la escalera es finita.
  for (let i = 0; n && i <= hierarchy.levels.length; i++) {
    if (n === nivelAmbito) return out;
    out.add(n);
    n = hierarchy.parentLevel(n);
  }
  return null;
}

/**
 * El plan de peticiones para listar las unidades de `nivelPedido` (un nivel que se pide
 * POR PADRE: municipio, sección, división) dentro de `ambito`, en la jerarquía EFECTIVA
 * `hierarchy` (ver la cabecera):
 *
 * - ámbito virtual → `base: null`; `porHijo` = las unidades reales de niveles
 *   intermedios que han entrado en él (sus hijos efectivos hasta el primer nivel real, a
 *   través de las virtuales anidadas); `deMovidos` si no hay ninguna. Una virtual que no
 *   vive (o que `virtuales` no conoce) no existe: plan vacío con `deMovidos`, que enseña
 *   nada en vez de pedir algo.
 * - ámbito real → `base` = él; `porHijo` = las entradas intermedias; `excluir` = las
 *   salidas intermedias. Sin reasignaciones que lo toquen, solo `base`.
 * - sin ámbito → `PLAN_SIN_AMBITO`.
 *
 * Si `nivelPedido` no está por debajo del ámbito no hay intermedios: solo `base` (o
 * `deMovidos` si el ámbito es virtual).
 */
export function planPeticionesAmbito(
  ambito: AmbitoRef | null,
  nivelPedido: string,
  hierarchy: Hierarchy,
  afectados: Afectados,
  virtuales: readonly UbicacionVirtual[],
): PlanPeticion {
  if (!ambito) return PLAN_SIN_AMBITO;
  const a: AmbitoRef = { nivel: ambito.nivel, codigo: codigoOficial(ambito.codigo).trim() };
  const virtual = esVirtual(a.codigo);
  const vacio = (): PlanPeticion => ({
    base: virtual ? null : a,
    porHijo: SIN_HIJOS,
    excluir: VACIO as Set<string>,
    deMovidos: virtual,
  });
  if (virtual) {
    const id = idDeVirtual(a.codigo);
    const existe = virtuales.some((v) => v.id === id) && afectados.virtualesVivas.some((v) => v.id === id);
    if (!existe) return vacio();
  }
  const intermedios = nivelesIntermedios(a.nivel, nivelPedido, hierarchy);
  if (!intermedios || intermedios.size === 0) return vacio();

  const porHijo: AmbitoRef[] = [];
  const vistos = new Set<string>();
  for (const h of afectados.entradasProfundasDe(a)) {
    // El hijo de una reasignación es siempre real (regla 4 de `reasignacion.ts`), pero
    // un `VIR:` aquí sería un 400: se filtra igual.
    if (!intermedios.has(h.nivel) || esVirtual(codigoOficial(h.codigo))) continue;
    const k = claveUnidad(h);
    if (vistos.has(k)) continue;
    vistos.add(k);
    porHijo.push({ nivel: h.nivel, codigo: codigoOficial(h.codigo).trim() });
  }
  let excluir: Set<string> | null = null;
  for (const h of afectados.salidasProfundasDe(a)) {
    if (!intermedios.has(h.nivel)) continue;
    (excluir ??= new Set()).add(claveUnidad(h));
  }
  if (porHijo.length === 0 && !excluir) return vacio();
  return {
    base: virtual ? null : a,
    porHijo: porHijo.length > 0 ? porHijo : SIN_HIJOS,
    excluir: excluir ?? (VACIO as Set<string>),
    deMovidos: virtual && porHijo.length === 0,
  };
}

/**
 * Las piezas de UNA respuesta del plan (`respuesta` = `plan.base` o un `plan.porHijo`)
 * que se quedan. Una pieza se cae si alguno de sus ancestros BASE por debajo del ámbito
 * de la respuesta está en `plan.excluir` (salió del ámbito) o en `plan.porHijo` (la trae
 * la respuesta de ese hijo; contarla aquí la duplicaría). Así:
 *
 *   · Castilla y León sin Burgos: las piezas de la respuesta `ccaa:08` bajo Burgos, fuera;
 *   · La Rioja con Burgos y sin Treviño (que salió de Burgos hacia Álava): de la respuesta
 *     `provincia:09`, fuera lo que cuelga de Treviño;
 *   · Castilla y León sin Burgos pero con Treviño (que salió de Burgos hacia Soria): de la
 *     base, fuera todo Burgos; Treviño llega por su propia respuesta `municipio:09001`.
 *
 * `ancestrosBaseDe(pieza)`: sus ancestros en la jerarquía BASE (la FK con la que respondió
 * el servidor), del padre hacia arriba: el `padre` que trae cada pieza (el servidor lo pone en
 * cada feature: un municipio, su provincia; una sección, su municipio; fase 3, C7) y, por encima, las
 * aristas de la base. Nunca su código cortado.
 *
 * Las piezas que se han movido ELLAS (del mismo nivel que lo pedido) no se miran aquí: las
 * compone `featuresHijosEfectivos`. La MISMA lista si no se cae ninguna.
 */
export function filtrarRespuesta<T>(
  piezas: T[],
  respuesta: AmbitoRef | null,
  plan: PlanPeticion,
  ancestrosBaseDe: (pieza: T) => readonly Miembro[],
): T[] {
  if (plan.excluir.size === 0 && plan.porHijo.length === 0) return piezas;
  const traidas = new Set(plan.porHijo.map(claveUnidad));
  const nivelRespuesta = respuesta?.nivel ?? null;
  const fuera = (t: T) => {
    for (const a of ancestrosBaseDe(t)) {
      // Solo por debajo del ámbito de la respuesta: lo de encima es la propia respuesta.
      if (a.nivel === nivelRespuesta) return false;
      const k = claveUnidad(a);
      if (plan.excluir.has(k) || traidas.has(k)) return true;
    }
    return false;
  };
  const out = piezas.filter((t) => !fuera(t));
  return out.length === piezas.length ? piezas : out;
}
