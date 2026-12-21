/**
 * El contraste de un color de identidad (partido, bloque, grupo) con el fondo, en los dos
 * temas (docs/diseno-producto.md §6.11: «Color [■ #e30613] contraste ✓ 4,7:1»).
 *
 * Ese color se pinta como relleno, barra o marca sobre la superficie de la app, así que se
 * le pide lo de un objeto gráfico (WCAG 1.4.11, ≥ 3:1), el mismo mínimo con que §4.2 valida
 * la paleta categórica: contra `--surface-1` de cada tema. Uno solo no basta: el color de un
 * partido es el mismo en claro y en oscuro, y lo que cumple sobre blanco puede perderse
 * sobre el fondo oscuro (y al revés).
 *
 * No hay fórmula nueva: la razón es la de `lib/map/bordeContraste.ts` y los fondos son los
 * de `TOKENS_POR_DEFECTO`, que `lib/__tests__/tokensMapa.test.ts` coteja con `globals.css`.
 */
import { CONTRASTE_MINIMO_BORDE, contraste } from "@/lib/map/bordeContraste";
import { TOKENS_POR_DEFECTO, rgbaDe, type TemaMapa } from "@/lib/map/tokensMapa";

/** Mínimo de WCAG 2.2 para objetos gráficos (1.4.11): el de las fronteras del mapa. */
export const CONTRASTE_MINIMO_COLOR = CONTRASTE_MINIMO_BORDE;

export interface ContrasteTema {
  tema: TemaMapa;
  /** Razón WCAG 2.x con `--surface-1` del tema. */
  razon: number;
  cumple: boolean;
}

const TEMAS: readonly TemaMapa[] = ["claro", "oscuro"];

/** El contraste de `color` con el fondo de cada tema; `null` si el color no se entiende. */
export function contrasteEnTemas(color: string): ContrasteTema[] | null {
  const c = rgbaDe(color);
  if (!c) return null;
  return TEMAS.map((tema) => {
    const f = rgbaDe(TOKENS_POR_DEFECTO[tema].surface1);
    const razon = f ? contraste([c[0], c[1], c[2]], [f[0], f[1], f[2]]) : 1;
    return { tema, razon, cumple: razon >= CONTRASTE_MINIMO_COLOR };
  });
}
