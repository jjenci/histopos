// Fábricas compartidas por los tests. NO es un fichero de test (vitest sólo recoge
// `*.test.ts`), así que vive aquí sin ejecutarse.

import { codigoOficial, nivelDeAgregado } from "@/lib/core/ambito";
import type { Miembro, SelectionGroup } from "@/lib/types";

/**
 * Un grupo de selección. La fuente de verdad son los `miembros`, pero se siguen
 * aceptando `codigos` como azúcar: se interpretan contra `nivel` (`provincia` por
 * defecto, que es lo que eran todos los grupos antes de que el ámbito llevase nivel) y
 * un prefijo de agregado declara el suyo propio.
 *
 * Escribir `{ ...G1, codigos: [...] }` a mano, cuando `codigos` era un espejo en el
 * tipo, lo desincronizaba de los miembros y rompía cosas lejos —pasó cuatro veces, y
 * dos de esos tests pasaban por la razón equivocada—. El espejo ya no existe en memoria
 * y esa clase de fallo con él, pero la fábrica se queda: es el punto único donde un
 * código suelto se convierte en el par (nivel, código) que el modelo usa.
 */
export function grupo(
  g: Omit<SelectionGroup, "miembros"> & {
    codigos?: string[];
    miembros?: Miembro[];
    nivel?: string;
  },
): SelectionGroup {
  const { nivel = "provincia", codigos, miembros, ...resto } = g;
  return {
    ...resto,
    miembros:
      miembros ??
      (codigos ?? []).map((c) => ({
        nivel: nivelDeAgregado(c) ?? nivel,
        codigo: codigoOficial(c),
      })),
  };
}
