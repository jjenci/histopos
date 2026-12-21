/**
 * La frontera de cada unidad, elegida por contraste con SU relleno (docs/diseno-producto.md
 * §4.2: «la forma de cada unidad la garantiza el borde (≥ 3:1)»).
 *
 * Un color de borde fijo por tema no puede cumplirlo: en oscuro `--map-borde` es claro y
 * desaparece sobre los pasteles del mapa político o la parte alta de una rampa; en claro es
 * oscuro y desaparece sobre los rellenos oscuros. Cada tema tiene por eso dos fronteras de
 * polaridad contraria (`--map-borde` y `--map-borde-inverso`) y aquí se elige, por relleno:
 *
 * 1. la normal si da ≥ 3:1;
 * 2. si no, la inversa si da ≥ 3:1;
 * 3. si ninguna llega, la de más contraste, salvo empate técnico (< 5 % de diferencia), que se
 *    queda con la normal para que dos rellenos casi iguales no alternen de frontera.
 *
 * El contraste es el de WCAG 2.x entre el relleno y el borde COMPUESTO sobre él con su
 * opacidad, que es lo que se ve. Se mide contra el color del relleno tal cual: la opacidad
 * del relleno (0,78) y el mapa base de debajo apenas lo mueven y no se conocen aquí.
 *
 * Sin relleno (transparente, «sin dato») o con un color que no se entienda: la normal.
 */
import { rgbaDe, type TokensMapa } from "@/lib/map/tokensMapa";

/** Mínimo de WCAG 2.2 para objetos gráficos (1.4.11). */
export const CONTRASTE_MINIMO_BORDE = 3;
/** Por debajo de esta ventaja relativa la inversa no compensa el cambio de frontera. */
const EMPATE = 1.05;

type Rgb = readonly [number, number, number];

function luminancia([r, g, b]: Rgb): number {
  const canal = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
}

/** Razón de contraste WCAG 2.x entre dos colores opacos. */
export function contraste(a: Rgb, b: Rgb): number {
  const [claro, oscuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (claro + 0.05) / (oscuro + 0.05);
}

/** El borde `color` con opacidad `alfa` sobre el relleno `fondo`, ya compuesto. */
function componer(color: Rgb, alfa: number, fondo: Rgb): Rgb {
  return [0, 1, 2].map((i) => alfa * color[i] + (1 - alfa) * fondo[i]) as unknown as Rgb;
}

/** Contraste que ve el ojo entre un relleno y un borde de opacidad `alfa` encima. */
export function contrasteBorde(relleno: string, borde: string, alfa: number): number | null {
  const f = rgbaDe(relleno);
  const b = rgbaDe(borde);
  if (!f || !b) return null;
  const fondo: Rgb = [f[0], f[1], f[2]];
  return contraste(componer([b[0], b[1], b[2]], alfa, fondo), fondo);
}

/**
 * Qué frontera lleva una unidad con relleno `relleno`: `"normal"` (`--map-borde`) o
 * `"inverso"` (`--map-borde-inverso`). `opacidadFija` sustituye a las opacidades de los dos
 * tokens (el mapa político dibuja la frontera más marcada, a la misma opacidad las dos).
 */
export function bordePorContraste(
  relleno: string,
  t: TokensMapa,
  opacidadFija?: number,
): "normal" | "inverso" {
  const f = rgbaDe(relleno);
  if (!f || f[3] < 1) return "normal";
  const normal = contrasteBorde(relleno, t.borde, opacidadFija ?? t.bordeOpacidad);
  const inverso = contrasteBorde(relleno, t.bordeInverso, opacidadFija ?? t.bordeInversoOpacidad);
  if (normal === null || inverso === null) return "normal";
  if (normal >= CONTRASTE_MINIMO_BORDE) return "normal";
  if (inverso >= CONTRASTE_MINIMO_BORDE) return "inverso";
  return inverso > normal * EMPATE ? "inverso" : "normal";
}
