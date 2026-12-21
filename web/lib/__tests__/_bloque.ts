/**
 * Ayudas de los tests para el bloque electoral de una fila (fase 5, P6d): el bloque va en la ranura del
 * dominio y se lee con `resultadoDe`; los tests escriben y leen sus filas en la forma plana de siempre
 * (la de la ruta vieja) y pasan por aquí.
 * - `conBloque(f)`: una fila escrita en plano (`{ clave, partidos, ganador… }`), con el bloque en su ranura.
 * - `plana(f)`: la fila con el bloque en plano, para leerlo (`plana(f).partidos`).
 */
import type { Fila } from "@/lib/core/fila";
import { comoFilaPlana, desdeFilaPlana, type BloqueElectoral, type ResultadoPlano } from "@/lib/dominios/electoral/tipos";

/** Una fila escrita en plano, con el bloque electoral en su ranura (la del mismo tipo que la de entrada). */
export function conBloque<T extends Fila>(f: T & Partial<BloqueElectoral>): T {
  return desdeFilaPlana(f) as T;
}

/** La fila con su bloque en plano (para leerlo en un test). */
export function plana<T extends Fila>(f: T): T & ResultadoPlano;
export function plana<T extends Fila>(f: T | null | undefined): (T & ResultadoPlano) | undefined;
export function plana<T extends Fila>(f: T | null | undefined): (T & ResultadoPlano) | undefined {
  return f ? (comoFilaPlana(f) as T & ResultadoPlano) : undefined;
}
