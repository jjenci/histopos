/**
 * La paleta del mapa político en cada tema (docs/diseno-producto.md §4.2, «Mapa político»).
 *
 * Dos fuentes de color, las dos en el tema CLARO como dato de partida:
 * - los colores de atlas de cada país (`coloresPais.ts`), a nivel país;
 * - diez pasteles para el coloreado por grafo (`PALETA_POLITICA`): niveles subnacionales y
 *   entidades sin país de hoy.
 *
 * TEMA OSCURO. En oscuro el mapa no usa los mismos colores claros: sobre ellos la frontera
 * clara del tema casi no se ve. Cada color tiene una variante oscura DERIVADA (`colorOscuro`),
 * la misma regla para todos: mismo tono en OKLCH, claridad llevada de [0,60, 0,98] a
 * [0,32, 0,52] conservando el orden (lo claro sigue siendo lo más claro) y croma igual,
 * recortado a la gama sRGB. Si con eso el rótulo claro no llega a 4,5:1, se baja la claridad
 * hasta que llegue. Resultado: el rótulo (`--map-etiqueta`) se lee con ≥ 4,5:1 y la frontera
 * normal del tema (`--map-borde`, a la opacidad del mapa político, `OPACIDAD_BORDE_POLITICO`)
 * contrasta ≥ 3:1 sobre todos, así que la frontera por contraste (`bordeContraste.ts`) elige
 * la NORMAL. Con la opacidad genérica del token (0,45) haría falta una claridad ≤ 0,37 y la
 * paleta perdería casi toda la separación entre vecinos: el mapa político dibuja su frontera a
 * 0,9 y se mide contra esa.
 *
 * VECINOS DISTINGUIBLES. Dos rellenos contiguos a menos de `UMBRAL_VECINOS` en ΔE OKLab se
 * separan cambiando la CLARIDAD del menor (`separarDeVecinos`): ≈ 3 diferencias apenas
 * perceptibles (la JND de OKLab ronda 0,02), y con la frontera entre medias se leen distintos.
 *
 * DEPENDENCIAS. Una colonia, un protectorado o un territorio lleva un color de la FAMILIA del
 * de su metrópoli (`colorDependencia`): el mismo tono, algo más apagado y desplazado hacia el
 * fondo (más claro en claro, más oscuro en oscuro), a ≥ `UMBRAL_VECINOS` de ella para que, si
 * lindan, se distingan con su frontera normal.
 *
 * Todo sale en hex: MapLibre y la frontera por contraste (vía `rgbaDe`) no entienden `oklch()`.
 */
import { TOKENS_POR_DEFECTO, rgbaDe, type TemaMapa } from "@/lib/map/tokensMapa";
import { contraste, contrasteBorde } from "@/lib/map/bordeContraste";
import { cromaEnGama, hexDeOklab, oklabDe, oklabDeOklch, oklchDe } from "@/lib/map/rampas";
import { COLORES_PAIS } from "./coloresPais";

/** Diez pasteles de atlas (ColorBrewer Set3 sin su gris, que se confundiría con «sin
 *  datos», ni su segundo amarillo). El rótulo oscuro se lee sobre todos. */
export const PALETA_POLITICA: readonly string[] = [
  "#8dd3c7",
  "#ffffb3",
  "#bebada",
  "#fb8072",
  "#80b1d3",
  "#fdb462",
  "#b3de69",
  "#fccde5",
  "#bc80bd",
  "#ccebc5",
];

/** Opacidad de la frontera en el mapa político, con las dos polaridades: ahí la frontera
 *  es el dato y se marca más que en el resto de lentes. */
export const OPACIDAD_BORDE_POLITICO = 0.9;

/** ΔE OKLab por debajo del cual dos rellenos contiguos se consideran «el mismo color». */
export const UMBRAL_VECINOS = 0.06;
/** Contraste mínimo del rótulo sobre cualquier relleno del mapa político (WCAG 1.4.3). */
export const CONTRASTE_ROTULO = 4.5;
/** Contraste mínimo de la frontera normal sobre cualquier relleno (WCAG 1.4.11). */
export const CONTRASTE_FRONTERA = 3;

/** Rango de claridad de partida (claro) y de llegada (oscuro) de la derivación. */
const CLARIDAD_CLARO: readonly [number, number] = [0.6, 0.98];
const CLARIDAD_OSCURO: readonly [number, number] = [0.32, 0.52];
/** Límites de lo que se acepta al separar o al derivar una dependencia: en claro, nada
 *  que se confunda con el blanco; en oscuro, nada que se funda con el mapa base. */
const CLARIDAD_MAXIMA_CLARO = 0.97;
const CLARIDAD_MINIMA_OSCURO = 0.28;

/** Pasos de claridad que prueba la separación entre vecinos, de menos a más. El primero
 *  ya supera el umbral (con margen para el redondeo a hex): tres del mismo color contiguos
 *  (las colonias australianas de 1900) caben en el rango de claridad del tema oscuro. */
const PASOS_SEPARAR = [0.07, 0.1, 0.135, 0.17, 0.21, 0.25, 0.3];
/** Desplazamiento de claridad y factor de croma de una dependencia respecto a su metrópoli. */
const PASOS_DEPENDENCIA = [0.07, 0.12, 0.17];
const CROMA_DEPENDENCIA = 0.7;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

function hexLch(L: number, C: number, h: number): string {
  return hexDeOklab(oklabDeOklch(L, cromaEnGama(L, C, h), h));
}

/** Distancia ΔE en OKLab (euclídea, en las unidades de OKLab: 0…~1). Infinita si alguno
 *  de los dos no se entiende. */
export function deltaEOk(a: string, b: string): number {
  const x = oklabDe(a);
  const y = oklabDe(b);
  if (!x || !y) return Infinity;
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

function rgb(color: string): [number, number, number] | null {
  const c = rgbaDe(color);
  return c ? [c[0], c[1], c[2]] : null;
}

/** Contraste del rótulo del tema (`--map-etiqueta`) sobre un relleno. */
export function contrasteRotulo(relleno: string, tema: TemaMapa): number {
  const f = rgb(relleno);
  const e = rgb(TOKENS_POR_DEFECTO[tema].etiqueta);
  return f && e ? contraste(f, e) : 0;
}

/** Contraste de la frontera NORMAL del tema, a la opacidad del mapa político, sobre un relleno. */
export function contrasteFronteraPolitica(relleno: string, tema: TemaMapa): number {
  return contrasteBorde(relleno, TOKENS_POR_DEFECTO[tema].borde, OPACIDAD_BORDE_POLITICO) ?? 0;
}

/** Un relleno vale en el tema si el rótulo se lee (≥ 4,5:1) y no se sale del rango de claridad. */
export function rellenoValido(color: string, tema: TemaMapa): boolean {
  const lch = oklchDe(color);
  if (!lch) return false;
  const [L] = lch;
  if (tema === "claro" ? L > CLARIDAD_MAXIMA_CLARO : L < CLARIDAD_MINIMA_OSCURO) return false;
  return contrasteRotulo(color, tema) >= CONTRASTE_ROTULO;
}

/**
 * La variante para el tema oscuro de un color claro de la paleta o de la tabla (ver la
 * cabecera): mismo tono, claridad en [0,32, 0,52] por la misma recta para todos, el croma de
 * siempre recortado a la gama, y algo menos de claridad si el rótulo no llegara a 4,5:1.
 */
export function colorOscuro(color: string): string {
  const lch = oklchDe(color);
  if (!lch) return color;
  const [L, C, h] = lch;
  const [l0, l1] = CLARIDAD_CLARO;
  const [d0, d1] = CLARIDAD_OSCURO;
  let Ld = d0 + ((clamp(L, l0, l1) - l0) * (d1 - d0)) / (l1 - l0);
  let out = hexLch(Ld, C, h);
  while (contrasteRotulo(out, "oscuro") < CONTRASTE_ROTULO && Ld > CLARIDAD_MINIMA_OSCURO) {
    Ld -= 0.005;
    out = hexLch(Ld, C, h);
  }
  return out;
}

const oscuros = new Map<string, string>();

/** Un color claro de la paleta o de la tabla, en el tema pedido (en oscuro, su variante). */
export function colorEnTema(color: string, tema: TemaMapa): string {
  if (tema === "claro") return color;
  let o = oscuros.get(color);
  if (o === undefined) {
    o = colorOscuro(color);
    oscuros.set(color, o);
  }
  return o;
}

/** La paleta del coloreado por grafo en el tema oscuro (mismo índice que la clara). */
export const PALETA_POLITICA_OSCURA: readonly string[] = PALETA_POLITICA.map(colorOscuro);

/** La paleta del coloreado por grafo del tema. */
export function paletaPolitica(tema: TemaMapa): readonly string[] {
  return tema === "claro" ? PALETA_POLITICA : PALETA_POLITICA_OSCURA;
}

/** El color de atlas de un país (alfa-3) en el tema, o `undefined` si no está en la tabla. */
export function colorAtlasEnTema(alfa3: string, tema: TemaMapa): string | undefined {
  const c = COLORES_PAIS[alfa3];
  return c ? colorEnTema(c, tema) : undefined;
}

function distanciaMinima(color: string, otros: readonly string[]): number {
  let m = Infinity;
  for (const o of otros) m = Math.min(m, deltaEOk(color, o));
  return m;
}

/** El primero de `candidatos` a ≥ `UMBRAL_VECINOS` de todos los `vecinos`; si ninguno, el
 *  que más se aleja del más cercano (el primero en caso de empate). */
function mejorCandidato(candidatos: readonly string[], vecinos: readonly string[]): { color: string; ok: boolean } {
  let mejor = candidatos[0];
  let distMejor = -1;
  for (const c of candidatos) {
    const d = distanciaMinima(c, vecinos);
    if (d >= UMBRAL_VECINOS) return { color: c, ok: true };
    if (d > distMejor) {
      mejor = c;
      distMejor = d;
    }
  }
  return { color: mejor, ok: false };
}

/**
 * Separa `color` de los `vecinos` ya pintados que se le parecen demasiado (ΔE OKLab <
 * `UMBRAL_VECINOS`) cambiando SOLO su claridad: primero en el sentido que lo aleja del
 * vecino más parecido, luego en el otro, con pasos crecientes, y siempre dentro de lo que
 * vale en el tema (`rellenoValido`). Determinista: los mismos vecinos dan el mismo color.
 * `ok` es `false` si ningún paso lo consigue (vuelve el que más se aleja).
 */
export function separarDeVecinos(
  color: string,
  vecinos: readonly string[],
  tema: TemaMapa,
): { color: string; ok: boolean } {
  if (distanciaMinima(color, vecinos) >= UMBRAL_VECINOS) return { color, ok: true };
  const lch = oklchDe(color);
  if (!lch) return { color, ok: false };
  const [L, C, h] = lch;
  // El vecino más parecido decide el sentido: si es más claro, se oscurece, y al revés.
  // Con la misma claridad, hacia el fondo del tema.
  let cercano = vecinos[0];
  for (const v of vecinos) if (deltaEOk(color, v) < deltaEOk(color, cercano)) cercano = v;
  const Lv = oklchDe(cercano)?.[0] ?? L;
  const haciaFondo = tema === "claro" ? 1 : -1;
  const sentido = Math.abs(Lv - L) < 0.005 ? haciaFondo : Lv > L ? -1 : 1;
  const candidatos: string[] = [];
  for (const paso of PASOS_SEPARAR) {
    for (const s of [sentido, -sentido]) {
      const c = hexLch(L + s * paso, C, h);
      if (rellenoValido(c, tema)) candidatos.push(c);
    }
  }
  if (candidatos.length === 0) return { color, ok: false };
  return mejorCandidato(candidatos, vecinos);
}

/**
 * El color de una dependencia (colonia, protectorado, territorio) de la metrópoli pintada
 * con `metropoli`: el mismo tono, croma × 0,7 y la claridad desplazada hacia el fondo del
 * tema (más clara en claro, más oscura en oscuro); si choca con un vecino, el desplazamiento
 * contrario o uno mayor. Queda siempre a ≥ `UMBRAL_VECINOS` de la metrópoli, así que una
 * colonia que linda con ella se distingue con la frontera normal y la diferencia de color.
 */
export function colorDependencia(metropoli: string, vecinos: readonly string[], tema: TemaMapa): string {
  const lch = oklchDe(metropoli);
  if (!lch) return metropoli;
  const [L, C, h] = lch;
  const haciaFondo = tema === "claro" ? 1 : -1;
  const candidatos: string[] = [];
  for (const paso of PASOS_DEPENDENCIA) {
    for (const s of [haciaFondo, -haciaFondo]) {
      const c = hexLch(L + s * paso, C * CROMA_DEPENDENCIA, h);
      if (rellenoValido(c, tema) && deltaEOk(c, metropoli) >= UMBRAL_VECINOS) candidatos.push(c);
    }
  }
  if (candidatos.length === 0) return metropoli;
  return mejorCandidato(candidatos, [metropoli, ...vecinos]).color;
}
