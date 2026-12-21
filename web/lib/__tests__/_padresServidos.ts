// Los PADRES SERVIDOS de los tests (fase 3, C7): desde que el padre de un municipio o de una sección no
// se saca de su código (`padrePorPrefijo`, fuera), la jerarquía lo sabe por una arista SUELTA (la que
// `useHierarchy` añade con el `padre` que sirve `/api/ubicaciones`: `lib/query/territorio/padresServidos.ts`),
// que no enumera su nivel. Los tests de núcleo que antes contaban con el prefijo declaran aquí las de sus
// unidades: es la jerarquía tal como la ve la aplicación cuando esas unidades están nombradas.

import { conAristasSueltas } from "@/lib/query/territorio/padresServidos";
import type { HierarchyData, HierarchyEdge } from "@/lib/types";

/** Una arista suelta: `[nivel del hijo, hijo, nivel del padre, padre]`. */
export type ParServido = readonly [string, string, string, string];

/** Las aristas sueltas de unos pares. */
export const aristasServidas = (pares: readonly ParServido[]): HierarchyEdge[] =>
  pares.map(([hijoNivel, hijoCodigo, padreNivel, padreCodigo]) => ({ hijoCodigo, hijoNivel, padreCodigo, padreNivel }));

/** `data` con los padres servidos de esas unidades (sin enumerar sus niveles). */
export function conPadresServidos(data: HierarchyData, pares: readonly ParServido[]): HierarchyData {
  return conAristasSueltas(data, aristasServidas(pares))!;
}

/** Los pares de unos municipios bajo su provincia (`[municipio, provincia]`). */
export const municipiosDe = (pares: ReadonlyArray<readonly [string, string]>): ParServido[] =>
  pares.map(([m, p]) => ["municipio", m, "provincia", p] as const);

/** Los pares de unas secciones bajo su municipio (`[sección, municipio]`). */
export const seccionesDe = (pares: ReadonlyArray<readonly [string, string]>): ParServido[] =>
  pares.map(([s, m]) => ["seccion", s, "municipio", m] as const);
