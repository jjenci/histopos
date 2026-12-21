/**
 * LOS PADRES COMPUESTOS DE SUS HIJAS por la jerarquía (generalización, fase 3, C5b y C6b): el agregado
 * de unas filas en sus padres de la jerarquía EFECTIVA, para cualquier par de niveles.
 *
 * Cada fila suma en su padre de la jerarquía EFECTIVA (`parentOf`, con las reasignaciones del
 * escenario ya aplicadas: Burgos en La Rioja, León en su comunidad virtual) y el total de cada padre
 * («N de M») son las hijas que la jerarquía le cuelga (`childrenOf`). Una sola pertenencia: la de las
 * aristas (hasta C5a, `agregarComunidades` leía la lista de provincias de cada comunidad de
 * `/api/ccaa`). Ningún nivel por su nombre: el de las hijas es el que cuelga del padre.
 *
 * La usan el módulo electoral (el resultado de las comunidades, que se compone de su base de
 * circunscripciones: votos, escaños, participación, simulación) y el núcleo donde un padre se
 * recompone en el cliente porque el valor del servidor no vale: una comunidad que el escenario
 * cambia (el autocompletado del servidor, S7, sigue la pertenencia de la BD). Fuera de eso el dato de
 * un padre lo sirve el servidor por su entidad (C5a). Vivió en el módulo electoral como adaptador de
 * la base provincial hasta C6b, que la deja en el núcleo: no sabe nada de elecciones.
 */
import { agregarPorPadre } from "@/lib/core/ambito";
import type { Fila } from "@/lib/core/fila";
import type { Hierarchy } from "@/lib/core/hierarchy";

/** Cómo componer los padres de la base. */
export interface PadresDeLaBase {
  /** El nivel de los padres que se componen (las comunidades); la base es el que cuelga de él. */
  nivelPadre: string;
  /** El nombre de un padre por su clave. Sin él, la fila se nombraría por la clave: no se compone. */
  nombreDe: (codigo: string) => string | undefined;
}

/**
 * Mapa `clave del padre → agregado` de las filas de la base (`base`, las del nivel que cuelga de
 * `nivelPadre`) en sus padres de `hierarchy` (la EFECTIVA del escenario). Cada agregado lleva la
 * clave de su padre (`id:N`, o `VIR:x` el de una virtual), la de su feature y la de las aristas, y su
 * nombre; los padres sin nombre no salen (nunca una clave en lo visible) y las filas sin padre
 * conocido se ignoran. Vacío si `nivelPadre` no tiene un único nivel debajo.
 */
export function agregarEnSusPadres<T extends Fila>(
  base: readonly T[],
  hierarchy: Hierarchy,
  o: PadresDeLaBase,
): Map<string, T> {
  const nivelBase = hierarchy.childLevel(o.nivelPadre);
  if (!nivelBase) return new Map();
  return agregarPorPadre(base, {
    nivelHijos: nivelBase,
    nivelPadre: o.nivelPadre,
    padreDe: (codigo) => {
      const padre = hierarchy.parentOf(codigo, nivelBase);
      return padre !== null && o.nombreDe(padre) !== undefined ? padre : null;
    },
    nombreDe: o.nombreDe,
    totalHijos: (padre) => {
      const n = hierarchy.childrenOf(padre, o.nivelPadre).length;
      return n > 0 ? n : undefined;
    },
    codigoDe: (padre) => padre,
  });
}
