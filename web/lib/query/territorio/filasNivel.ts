/**
 * LAS FILAS POR NIVEL de una vista (generalización, fase 3, C6b): lo que el punto único conoce de un
 * nivel que no es el de la vista, y la regla que dice cuál es la BASE de composición de la raíz.
 *
 * Hasta C6b el contrato del punto único llevaba las provincias de España por su nombre
 * (`provItems`, `provItemsEf`, `scenProvItems`, `scenProvAjustado`) y cada consumidor sabía que eran
 * «las provincias, siempre cargadas». Ahora pide las filas del nivel que le interesa
 * (`filasNivel(nivel)`): las de la base de composición, las de un nivel que se compone de ella, las
 * de los países del mundo… o ninguna, si la vista no las tiene. Nadie da por hecho que haya
 * provincias.
 *
 * Puro y sin React: lo importan el punto único, el resolvedor del módulo electoral y los tests. Las
 * reglas de la rama de la raíz (cuál es la base, qué niveles cuelgan de ella) están en
 * `lib/core/raiz.ts`.
 */
import { esVirtual, virtualCode } from "@/lib/core/ambito";
import type { Fila } from "@/lib/core/fila";
import type { UbicacionVirtual } from "@/lib/types";

/** Qué filas de un nivel: las del escenario (por defecto) o las reales con las virtuales vivas. */
export interface OpcionesFilasNivel {
  /**
   * `true`: las filas REALES de la base (identidad y, mirando una elección, su resultado oficial) más
   * una por cada unidad virtual viva del nivel, sin resolver el escenario. Es lo que necesita quien
   * resuelve otro escenario sobre ellas (la B de una comparación) o solo las nombra.
   */
  real?: boolean;
}

/** Las filas que la vista conoce de un nivel (`[]` si no tiene ninguna). */
export type FilasNivel = (nivel: string, o?: OpcionesFilasNivel) => readonly Fila[];

const SIN_FILAS: readonly Fila[] = Object.freeze([]);

/** Las filas de un nivel: las del escenario y, aparte, las reales (si difieren). */
export interface EntradaFilasNivel {
  nivel: string;
  filas: readonly Fila[];
  reales?: readonly Fila[];
}

/**
 * `filasNivel` sobre unas entradas por nivel (la primera de cada nivel gana) y la lista de los
 * niveles que tienen filas. Sin entradas, nada. Pura.
 */
export function filasPorNivel(entradas: readonly EntradaFilasNivel[]): {
  filasNivel: FilasNivel;
  niveles: readonly string[];
} {
  const esc = new Map<string, readonly Fila[]>();
  const reales = new Map<string, readonly Fila[]>();
  for (const e of entradas) {
    if (esc.has(e.nivel) || e.filas.length === 0) continue;
    esc.set(e.nivel, e.filas);
    reales.set(e.nivel, e.reales ?? e.filas);
  }
  return {
    filasNivel: (nivel, o) => (o?.real ? reales : esc).get(nivel) ?? SIN_FILAS,
    niveles: [...esc.keys()],
  };
}

/** La fila de una unidad virtual: identidad y nombre, sin dato propio ni campos de ningún dominio. */
export function filaVirtual(codigo: string, nombre: string, id: number): Fila {
  return { id, clave: codigo, nombre };
}

/**
 * `filas` más una fila por cada unidad VIRTUAL viva de `nivel` que no esté ya (identidad y nombre,
 * sin dato: ningún servidor lo publica). Es lo que permite resolver una virtual como una unidad más
 * (una provincia virtual: su circunscripción de 0 escaños la inyecta la baseline) y nombrarla. La
 * MISMA lista sin virtuales del nivel. Pura.
 */
export function conFilasVirtuales<T extends Fila>(
  filas: readonly T[],
  virtualesVivas: readonly UbicacionVirtual[],
  nivel: string | null,
): readonly (T | Fila)[] {
  const virtuales = nivel ? virtualesVivas.filter((v) => v.nivel === nivel) : [];
  if (virtuales.length === 0) return filas;
  const ya = new Set(filas.map((it) => it.clave));
  const nuevas = virtuales
    .filter((v) => !ya.has(virtualCode(v.id)))
    .map((v, k) => filaVirtual(virtualCode(v.id), v.label, -100 - k));
  return nuevas.length > 0 ? [...filas, ...nuevas] : filas;
}

/** ¿Es la fila la de una unidad virtual? */
export const esFilaVirtual = (f: Fila): boolean => esVirtual(f.clave);
