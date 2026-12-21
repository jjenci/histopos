// ─────────────────────────────────────────────────────────────────────────────
// Recorrer las marcas de un gráfico con el teclado (§9.2: «puntos/barras enfocables con
// flechas cuando ≤ 200 marcas»). Puro: dada la marca actual y la tecla, cuál es la siguiente.
//
// El patrón es el de foco itinerante (roving tabindex): UNA sola marca está en el orden de
// Tab (tabIndex 0) y las flechas mueven el foco dentro; Tab sale del gráfico. Con más de
// `MAX_MARCAS_TECLADO` marcas no hay paradas: el resumen de la `figcaption` las sustituye.
// ─────────────────────────────────────────────────────────────────────────────

/** Por encima de esto, las marcas no se enfocan (§9.2). */
export const MAX_MARCAS_TECLADO = 200;

/** Una marca de una rejilla serie × posición: `s` es la serie (visible) y `x` la posición. */
export interface Celda {
  s: number;
  x: number;
}

/** Las teclas que mueven el foco (las demás no las toca el gráfico). */
const TECLAS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"]);

/**
 * Siguiente marca de una rejilla de `nS` series × `nX` posiciones, donde `hay(s, x)` dice si
 * existe (los huecos sin dato se saltan):
 *
 * - ← →: posición anterior o siguiente de la MISMA serie.
 * - ↑ ↓: la serie anterior o siguiente (el orden de la leyenda) que tenga alguna marca, en la
 *   misma posición si la tiene y, si no, en la más cercana (a igual distancia, la anterior).
 * - Inicio / Fin: primera y última marca de la serie.
 *
 * `null` = la tecla no es de navegación. Contra un borde devuelve `actual`: la tecla se
 * consume igual (que la flecha no desplace la página) pero el foco no se mueve.
 */
export function moverEnRejilla(
  hay: (s: number, x: number) => boolean,
  nS: number,
  nX: number,
  actual: Celda,
  tecla: string,
): Celda | null {
  if (!TECLAS.has(tecla)) return null;
  const { s, x } = actual;
  switch (tecla) {
    case "ArrowLeft":
      for (let i = x - 1; i >= 0; i--) if (hay(s, i)) return { s, x: i };
      return actual;
    case "ArrowRight":
      for (let i = x + 1; i < nX; i++) if (hay(s, i)) return { s, x: i };
      return actual;
    case "Home":
      for (let i = 0; i < nX; i++) if (hay(s, i)) return { s, x: i };
      return actual;
    case "End":
      for (let i = nX - 1; i >= 0; i--) if (hay(s, i)) return { s, x: i };
      return actual;
    default: {
      const paso = tecla === "ArrowUp" ? -1 : 1;
      for (let otra = s + paso; otra >= 0 && otra < nS; otra += paso) {
        const cerca = masCercana((i) => hay(otra, i), nX, x);
        if (cerca !== null) return { s: otra, x: cerca };
      }
      return actual;
    }
  }
}

/** La posición con marca más cercana a `x` (a igual distancia, la anterior), o null. */
function masCercana(hay: (x: number) => boolean, nX: number, x: number): number | null {
  for (let d = 0; d < nX; d++) {
    if (x - d >= 0 && hay(x - d)) return x - d;
    if (x + d < nX && hay(x + d)) return x + d;
  }
  return null;
}

/** Índices de `valores` ordenados de menor a mayor (a igualdad, por índice: estable). */
function ordenPor(valores: readonly number[]): number[] {
  return valores.map((_, i) => i).sort((a, b) => valores[a] - valores[b] || a - b);
}

/**
 * Siguiente punto de una nube (Dispersión), por índice en el array de puntos:
 *
 * - ← →: el anterior o el siguiente en el eje X.
 * - ↑ ↓: el siguiente más alto o más bajo en el eje Y.
 * - Inicio / Fin: el de menor y el de mayor X.
 *
 * `null` = la tecla no es de navegación; contra un borde, `actual`.
 */
export function moverEnNube(
  xs: readonly number[],
  ys: readonly number[],
  actual: number,
  tecla: string,
): number | null {
  if (!TECLAS.has(tecla) || xs.length === 0) return null;
  const porX = ordenPor(xs);
  if (tecla === "Home") return porX[0];
  if (tecla === "End") return porX[porX.length - 1];
  const orden = tecla === "ArrowLeft" || tecla === "ArrowRight" ? porX : ordenPor(ys);
  const paso = tecla === "ArrowLeft" || tecla === "ArrowDown" ? -1 : 1;
  const pos = orden.indexOf(actual);
  if (pos < 0) return orden[0];
  return orden[pos + paso] ?? actual;
}
