/**
 * El color del texto que va ENCIMA de un color de identidad: un partido, un bloque del
 * pactómetro (docs/diseno-producto.md §4.2, «Partidos», regla 1: «el texto encima de un color
 * de partido se elige por contraste (`fg` o `surface-0`, el que dé ≥ 4,5)»).
 *
 * El color de un partido viene de la BD y es el mismo en los dos temas, así que un texto fijo
 * (el blanco de antes) se pierde sobre los partidos claros. En cada tema `fg` y `surface-0`
 * tienen polaridad contraria (uno claro y otro oscuro), así que el de más contraste es el que
 * llega a 4,5 cuando alguno llega. Sobre un color de luminancia media (un rojo o un azul
 * medios) ninguno llega, y se queda igualmente el de más contraste.
 *
 * No hay fórmula nueva: la razón es la de `lib/map/bordeContraste.ts`.
 */
import { contraste } from "@/lib/map/bordeContraste";
import { rgbaDe } from "@/lib/map/tokensMapa";
import type { TokensUI } from "./tokens";

/** Mínimo de WCAG 2.2 para texto normal (1.4.3). */
export const CONTRASTE_MINIMO_TEXTO = 4.5;

type Rgb = [number, number, number];

const rgbDe = (color: string): Rgb | null => {
  const c = rgbaDe(color);
  return c ? [c[0], c[1], c[2]] : null;
};

/**
 * `t.fg` o `t.surface0`, el que más contraste dé con `fondo`. Con un `fondo` que no se
 * entienda (o tokens sin resolver), `t.fg`: el texto de siempre.
 */
export function textoSobre(fondo: string, t: Pick<TokensUI, "fg" | "surface0">): string {
  const f = rgbDe(fondo);
  const fg = rgbDe(t.fg);
  const superficie = rgbDe(t.surface0);
  if (!f || !fg || !superficie) return t.fg;
  return contraste(superficie, f) > contraste(fg, f) ? t.surface0 : t.fg;
}
