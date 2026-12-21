/**
 * LA RAMA DE LA RAÍZ de la jerarquía (generalización, fase 3, C6b): qué niveles cuelgan de la raíz
 * por su rama (las comunidades de España y lo de debajo), cuál es la BASE con que se componen sus
 * agregados y qué vistas miran desde la raíz hacia arriba (los países y las subregiones del mapa
 * mundial). Todo lo dice la jerarquía: ningún nivel por su nombre.
 *
 * Puro y sin React (lo importan el store, el punto único, el Inspector y el módulo electoral).
 */
import type { Hierarchy } from "./hierarchy";

/**
 * El primer nivel bajo la raíz: el que cuelga de ella por su rama (`childLevel` con su clave; desde
 * «Países», España baja a sus comunidades). Puro.
 */
export function nivelBajoLaRaiz(hierarchy: Hierarchy): string | null {
  const r = hierarchy.raiz;
  if (!r) return null;
  return hierarchy.childLevel(r.nivel, r.codigo.trim());
}

/**
 * El nivel de la BASE de composición de la raíz: el de las hijas de las unidades que cuelgan de ella
 * por su rama (en España, las provincias: las hijas de las comunidades). Con sus filas se componen
 * las unidades de encima que el cliente compone (las que cambia el escenario, la raíz por defecto del
 * Inspector, un país virtual hecho de comunidades), y es el de las circunscripciones de una elección
 * de la raíz. Lo dice la jerarquía, sin ningún nivel por su nombre; `null` sin raíz. Pura.
 */
export function nivelBaseDeLaRaiz(hierarchy: Hierarchy): string | null {
  const bajo = nivelBajoLaRaiz(hierarchy);
  return bajo ? hierarchy.childLevel(bajo) : null;
}

/**
 * Los niveles de la rama de la raíz con los que se componen sus agregados, de arriba abajo: el que
 * cuelga de ella (las comunidades) y la base (las provincias). Lo que sale de la raíz hacia otro país
 * en un escenario es una unidad de uno de ellos. Pura.
 */
export function nivelesDeLaRama(hierarchy: Hierarchy): string[] {
  const bajo = nivelBajoLaRaiz(hierarchy);
  const base = nivelBaseDeLaRaiz(hierarchy);
  return [bajo, base].filter((n): n is string => n !== null);
}

/**
 * ¿Cuelga `nivel` de la raíz por su rama (las comunidades y todo lo que está debajo)? Son los niveles
 * cuya vista tiene la raíz por ubicación por defecto: el Inspector enseña su agregado sin selección.
 * Los del mundo (los países, las subregiones) y las divisiones de otro país, no. Pura.
 */
export function enLaRamaDeLaRaiz(nivel: string, hierarchy: Hierarchy): boolean {
  const bajo = nivelBajoLaRaiz(hierarchy);
  return bajo !== null && (nivel === bajo || hierarchy.esDescendiente(nivel, bajo));
}

/**
 * ¿Mira la vista desde la raíz hacia arriba (su nivel o uno de sus antepasados: los países y las
 * subregiones del mapa mundial)? Ahí lo que sale de la raíz cambia un país (el suyo o uno virtual).
 * Pura.
 */
export function sobreLaRaiz(nivel: string, hierarchy: Hierarchy): boolean {
  const r = hierarchy.raiz?.nivel;
  return !!r && (nivel === r || hierarchy.esDescendiente(r, nivel));
}

/**
 * ¿Opera la frontera de detalle (desplegar una unidad en sus hijas, agrupar en su padre) sobre la
 * vista ENTERA de `nivel`, sin ámbito? En los niveles de la rama de la raíz con que se componen sus
 * agregados (las comunidades, las provincias) y en el de la raíz cuando es el de los países del mapa
 * mundial (el que la raíz comparte con los demás países). La vista por un nivel servido
 * (las divisiones de un país) opera siempre con ámbito, aparte. Lo comparten el punto único y el gesto
 * (`useTerritoryInteraction`). Pura.
 */
export function nivelConFrontera(nivel: string, hierarchy: Hierarchy): boolean {
  if (nivelesDeLaRama(hierarchy).includes(nivel)) return true;
  // El de la raíz cuando es el de los países del mundo: de él cuelga una rama reservada a la raíz
  // (`soloRaiz`, sus comunidades) y la de los demás países.
  return (
    nivel === hierarchy.raiz?.nivel && hierarchy.childLevels(nivel).some((n) => hierarchy.level(n)?.soloRaiz === true)
  );
}

/**
 * ¿Se RECOMPONE EN EL CLIENTE, desde sus hijas con la pertenencia efectiva, una unidad de `nivel` cuyo
 * contenido cambia el escenario? Sí si la jerarquía enumera entero el nivel de sus hijas (el cliente las
 * conoce todas: las provincias de una comunidad, los países de una subregión) y no es el de la raíz. Su
 * valor del servidor es el de la pertenencia de la BD y no vale: se suprime y se recompone. Los demás
 * (una provincia, un país: sus hijas se piden por padre) publican dato propio y se ajustan por delta.
 * Antes era una lista con los dos niveles por su nombre (IND-65, NIV-62; fase 3, C6b). Pura.
 */
export function nivelCompuestoEnCliente(nivel: string, hierarchy: Hierarchy): boolean {
  if (nivel === hierarchy.raiz?.nivel) return false;
  const hijas = hierarchy.childLevel(nivel);
  return hijas !== null && hierarchy.unidadesDe(hijas).length > 0;
}
