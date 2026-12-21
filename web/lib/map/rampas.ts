/**
 * Rampas de color de magnitud y de cambio (docs/diseno-producto.md §4.2, «Rampa secuencial»
 * y «Rampa divergente»).
 *
 * Núcleo puro, sin React ni DOM: lo usan la coropleta del dato y de la consulta
 * (`computeGradientColors`), las clases de valor, la participación, los puntos por población
 * y la leyenda, para que el mapa y su leyenda no puedan contar escalas distintas.
 *
 * - La rampa por defecto es UNA: los nueve pasos `--seq-*` del tema (teal, h ≈ 190° OKLCH).
 *   En claro va de claro a oscuro y en oscuro de oscuro a claro: «poco» se funde con el fondo
 *   y «mucho» se separa de él. Los valores vigentes los da `useTokensMapa().seq`; aquí solo
 *   está la copia por tema (`RAMPA_SECUENCIAL`) de `TOKENS_POR_DEFECTO`, que su test coteja
 *   con `globals.css`.
 * - Un Δ (las métricas con `escala: "divergente"`, `lib/core/metrics.ts`) no es magnitud:
 *   se pinta con la rampa divergente `--div-*` (`colorDivergente`), simétrica alrededor de
 *   un punto medio declarado (0 = sin cambio), que lleva el gris neutro `--div-0`.
 * - Entre paso y paso se interpola en OKLab, que es perceptualmente uniforme: la mezcla en
 *   sRGB de antes (blanco → color) agrisaba los medios y daba saltos de claridad desiguales.
 * - Los colores salen SIEMPRE en hex (`#rrggbb`): MapLibre y la frontera por contraste
 *   (`bordeContraste.ts`, vía `rgbaDe`) no entienden `oklch()`.
 */
import { TOKENS_POR_DEFECTO, rgbaDe, type TemaMapa } from "@/lib/map/tokensMapa";

/** Cuántos pasos tiene una rampa secuencial (los `--seq-1…9`). */
export const PASOS_RAMPA = 9;

/** La rampa secuencial por defecto de cada tema (`--seq-1…9`). La única constante de rampa. */
export const RAMPA_SECUENCIAL: Readonly<Record<TemaMapa, readonly string[]>> = {
  claro: TOKENS_POR_DEFECTO.claro.seq,
  oscuro: TOKENS_POR_DEFECTO.oscuro.seq,
};

/**
 * La rampa divergente por defecto de cada tema (`--div-n4…p4`, §4.2): morado ↔ naranja con
 * el gris neutro `--div-0` en el centro (índice 4). Los vigentes los da `useTokensMapa().div`.
 */
export const RAMPA_DIVERGENTE: Readonly<Record<TemaMapa, readonly string[]>> = {
  claro: TOKENS_POR_DEFECTO.claro.div,
  oscuro: TOKENS_POR_DEFECTO.oscuro.div,
};

/** Percentiles que acotan la escala continua (p2–p98): un atípico no se come la rampa. */
const PERCENTIL_RECORTE = 2;

// ── OKLab / OKLCH (Björn Ottosson, 2020) ────────────────────────────────────────

export type Oklab = readonly [number, number, number];
/** `[L, C, h]`: claridad 0…1, croma ≥ 0 y tono en grados 0…360. */
export type Oklch = readonly [number, number, number];

const aLineal = (c: number): number => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const aGamma = (v: number): number => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** Un color CSS de los que entiende `rgbaDe` (hex o `rgb()`), en OKLab. `null` si no lo entiende. */
export function oklabDe(color: string): Oklab | null {
  const rgba = rgbaDe(color);
  if (!rgba) return null;
  const r = aLineal(rgba[0]);
  const g = aLineal(rgba[1]);
  const b = aLineal(rgba[2]);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** OKLab → sRGB lineal, sin recortar (fuera de gama sale de 0…1). */
function linealDeOklab([L, a, b]: Oklab): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** OKLab → `#rrggbb`, recortando cada canal a la gama sRGB. */
export function hexDeOklab(lab: Oklab): string {
  return `#${linealDeOklab(lab)
    .map((v) => {
      const c = Math.round(aGamma(Math.max(0, Math.min(1, v))) * 255);
      return Math.max(0, Math.min(255, c)).toString(16).padStart(2, "0");
    })
    .join("")}`;
}

/** Un color CSS en OKLCH. Sin croma (un gris) el tono no significa nada y sale 0. */
export function oklchDe(color: string): Oklch | null {
  const lab = oklabDe(color);
  if (!lab) return null;
  const C = Math.hypot(lab[1], lab[2]);
  const h = C < 1e-6 ? 0 : ((Math.atan2(lab[2], lab[1]) * 180) / Math.PI + 360) % 360;
  return [lab[0], C, h];
}

/** `[L, C, h]` → OKLab (sin comprobar la gama: ver `cromaEnGama`). */
export function oklabDeOklch(L: number, C: number, h: number): Oklab {
  const rad = (h * Math.PI) / 180;
  return [L, C * Math.cos(rad), C * Math.sin(rad)];
}

function enGama(lab: Oklab): boolean {
  return linealDeOklab(lab).every((v) => v >= -1e-4 && v <= 1 + 1e-4);
}

/** El mayor croma ≤ `C` que cabe en sRGB con esa claridad y ese tono (se baja el croma, no se
 *  toca ni la claridad ni el tono: así la rampa conserva su curva y su color). */
export function cromaEnGama(L: number, C: number, h: number): number {
  if (enGama(oklabDeOklch(L, C, h))) return C;
  let dentro = 0;
  let fuera = C;
  for (let i = 0; i < 24; i++) {
    const medio = (dentro + fuera) / 2;
    if (enGama(oklabDeOklch(L, medio, h))) dentro = medio;
    else fuera = medio;
  }
  return dentro;
}

// ── Interpolar una rampa ────────────────────────────────────────────────────────

const TRANSPARENTE = "rgba(0,0,0,0)";
const EPS = 1e-9;

/**
 * Prepara una rampa para muchas consultas (una coropleta pide miles): los pasos se pasan a
 * OKLab una sola vez. `t` en 0…1 (se recorta); en un paso exacto devuelve ese paso TAL CUAL.
 */
export function interpolador(pasos: readonly string[]): (t: number) => string {
  if (pasos.length === 0) return () => TRANSPARENTE;
  if (pasos.length === 1) return () => pasos[0];
  const labs = pasos.map(oklabDe);
  const ultimo = pasos.length - 1;
  return (t: number) => {
    const u = Number.isFinite(t) ? Math.max(0, Math.min(1, t)) : 0;
    const pos = u * ultimo;
    const i = Math.min(ultimo - 1, Math.floor(pos + EPS));
    const f = pos - i;
    if (f <= EPS) return pasos[i];
    if (f >= 1 - EPS) return pasos[i + 1];
    const a = labs[i];
    const b = labs[i + 1];
    if (!a || !b) return f < 0.5 ? pasos[i] : pasos[i + 1];
    return hexDeOklab([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
  };
}

/** El color de la posición `t` (0…1) de la rampa, interpolado en OKLab entre sus pasos. */
export function interpolarRampa(pasos: readonly string[], t: number): string {
  return interpolador(pasos)(t);
}

/**
 * El color de un paso (1…`PASOS_RAMPA`, en la escala de nueve) de una rampa. Un paso entero
 * es ese paso tal cual; uno fraccionario (más de nueve clases) se interpola.
 */
export function colorDePaso(paso: number, pasos: readonly string[]): string {
  return interpolarRampa(pasos, (paso - 1) / (PASOS_RAMPA - 1));
}

/** El color que representa a una rampa en una muestra suelta (la ficha, los puntos): el
 *  paso 7, bien separado del fondo en los dos temas. */
export function colorDeMuestra(pasos: readonly string[]): string {
  return colorDePaso(7, pasos);
}

/**
 * Los pasos (1…9) que usan `n` clases discretas (§4.2: 5 → {2,4,5,6,8}; 7 → {1,2,4,5,6,8,9}).
 * Hasta cinco se reparten entre el 2 y el 8; desde seis, entre el 1 y el 9 (el paso 1 casi
 * se funde con el fondo y solo compensa cuando hacen falta más tonos). Los empates se
 * redondean hacia el centro. Con más de nueve clases, posiciones fraccionarias (interpoladas).
 */
export function pasosDeClases(n: number): number[] {
  const k = Math.floor(n);
  if (!(k > 0)) return [];
  const centro = (PASOS_RAMPA + 1) / 2;
  if (k === 1) return [centro];
  const [lo, hi] = k <= 5 ? [2, 8] : [1, PASOS_RAMPA];
  return Array.from({ length: k }, (_, i) => {
    const x = lo + ((hi - lo) * i) / (k - 1);
    if (k > PASOS_RAMPA) return x;
    if (Math.abs(x - Math.floor(x) - 0.5) < EPS) return x < centro ? Math.ceil(x) : Math.floor(x);
    return Math.round(x);
  });
}

// ── Dominio de la escala ────────────────────────────────────────────────────────

/** La escala de una coropleta continua, con lo que la leyenda necesita contar de ella. */
export interface DominioRobusto {
  /** Extremo inferior de la escala (p2): lo que quede por debajo lleva el primer paso. */
  min: number;
  /** Extremo superior de la escala (p98): lo que quede por encima lleva el último paso. */
  max: number;
  mediana: number;
  /** Valores por debajo de `min` («◂ menor que» en la leyenda). */
  porDebajo: number;
  /** Valores por encima de `max` («▸ mayor que» en la leyenda). */
  porEncima: number;
  /** Cuántos valores finitos había. */
  n: number;
}

function ordenados(valores: Iterable<number>): number[] {
  const v: number[] = [];
  for (const x of valores) if (typeof x === "number" && Number.isFinite(x)) v.push(x);
  return v.sort((a, b) => a - b);
}

function medianaDe(v: readonly number[]): number {
  const m = (v.length - 1) / 2;
  return (v[Math.floor(m)] + v[Math.ceil(m)]) / 2;
}

function describir(v: readonly number[], min: number, max: number): DominioRobusto {
  let porDebajo = 0;
  let porEncima = 0;
  for (const x of v) {
    if (x < min) porDebajo++;
    else if (x > max) porEncima++;
  }
  return { min, max, mediana: medianaDe(v), porDebajo, porEncima, n: v.length };
}

/**
 * La escala robusta de unos valores: de p2 a p98, para que un atípico (Madrid en población,
 * un municipio de 10 habitantes en una tasa) no deje a todos los demás en un mismo color.
 *
 * Los percentiles se toman por rango, sin interpolar: se recortan `⌊2 % · (n − 1)⌋` valores por
 * cada lado, así que con 50 valores o menos la escala es el mínimo y el máximo de verdad (con
 * pocas ubicaciones, recortar sería esconder una de cada lado sin razón). Si el recorte deja
 * una escala de anchura cero pero los valores no son todos iguales, vuelve al mínimo y al
 * máximo: una escala plana pintaría casi todo del mismo color. `null` sin valores finitos.
 */
export function dominioRobusto(valores: Iterable<number>): DominioRobusto | null {
  const v = ordenados(valores);
  const n = v.length;
  if (n === 0) return null;
  const k = Math.floor(((n - 1) * PERCENTIL_RECORTE) / 100);
  let min = v[k];
  let max = v[n - 1 - k];
  if (min === max && v[0] < v[n - 1]) {
    min = v[0];
    max = v[n - 1];
  }
  return describir(v, min, max);
}

/**
 * Como `dominioRobusto`, pero con los extremos ya fijados (la escala COMÚN de una comparación):
 * cuenta la mediana y lo que queda fuera de esos valores. `null` sin valores finitos.
 */
export function dominioFijado(valores: Iterable<number>, [min, max]: readonly [number, number]): DominioRobusto | null {
  const v = ordenados(valores);
  return v.length === 0 ? null : describir(v, min, max);
}

/**
 * Dónde cae `v` en la escala, de 0 a 1 (recortado). Con una escala de anchura cero (un solo
 * valor, o todos iguales), el centro de la rampa: no hay magnitud que comparar.
 */
export function posicionEnDominio(v: number, [min, max]: readonly [number, number]): number {
  if (!(max > min)) return v < min ? 0 : v > max ? 1 : 0.5;
  return Math.max(0, Math.min(1, (v - min) / (max - min)));
}

/** El color de `v` en una rampa secuencial sobre el dominio `[min, max]` (fuera, los extremos). */
export function colorSecuencial(v: number, dominio: readonly [number, number], pasos: readonly string[]): string {
  return interpolarRampa(pasos, posicionEnDominio(v, dominio));
}

// ── Escala divergente (Δ) ───────────────────────────────────────────────────────

/** Una escala divergente: simétrica alrededor de un punto medio DECLARADO (§4.2). */
export interface EscalaDivergente {
  /** El punto medio (0 en un Δ: «sin cambio»). Lleva el paso central, `--div-0`. */
  centro?: number;
  /** Lo que la escala abarca a CADA lado del centro: `centro ± semiancho` son los extremos. */
  semiancho: number;
}

/** La escala divergente de unos valores, con lo que la leyenda necesita contar de ella. Es un
 *  `DominioRobusto` cuyo `[min, max]` es `centro ± semiancho`. */
export interface DominioDivergente extends DominioRobusto {
  centro: number;
  semiancho: number;
}

/** ¿Es la escala de una rampa divergente? (La leyenda la dibuja con su centro.) */
export function esDominioDivergente(d: DominioRobusto | null | undefined): d is DominioDivergente {
  return !!d && typeof (d as Partial<DominioDivergente>).semiancho === "number";
}

/**
 * La escala divergente de unos valores alrededor de `centro`: la robusta (p2–p98,
 * `dominioRobusto`) hecha SIMÉTRICA, con `semiancho = max(|p2 − centro|, |p98 − centro|)`.
 * Así el centro siempre lleva el gris neutro y la misma distancia a cada lado lleva la misma
 * intensidad: un +3 y un −3 se leen igual de fuertes aunque no haya ningún −3. Lo que quede
 * más allá de `centro ± semiancho` lleva el color del extremo y la leyenda lo cuenta.
 * `null` sin valores finitos.
 */
export function dominioDivergente(valores: Iterable<number>, centro = 0): DominioDivergente | null {
  const v = ordenados(valores);
  const robusto = dominioRobusto(v);
  if (!robusto) return null;
  const semiancho = Math.max(Math.abs(robusto.min - centro), Math.abs(robusto.max - centro));
  return { ...describir(v, centro - semiancho, centro + semiancho), centro, semiancho };
}

/**
 * La escala divergente que ocupa el dominio `[min, max]` (simétrico: el de `dominioDivergente`,
 * o el común de una comparación): su centro es el punto medio y su semiancho, la mitad.
 */
export function escalaDivergenteDe([min, max]: readonly [number, number]): Required<EscalaDivergente> {
  return { centro: (min + max) / 2, semiancho: (max - min) / 2 };
}

/**
 * Como `dominioDivergente`, pero con los extremos ya fijados (la escala COMÚN de una
 * comparación): cuenta la mediana y lo que queda fuera. `null` sin valores finitos.
 */
export function dominioDivergenteFijado(
  valores: Iterable<number>,
  dominio: readonly [number, number],
): DominioDivergente | null {
  const v = ordenados(valores);
  if (v.length === 0) return null;
  const { centro, semiancho } = escalaDivergenteDe(dominio);
  return { ...describir(v, centro - semiancho, centro + semiancho), centro, semiancho };
}

/**
 * Dónde cae `v` en una rampa divergente, de 0 a 1 (recortado): el centro en 0,5 y
 * `centro ± semiancho` en los extremos. Con semiancho cero (todo igual al centro), el
 * centro; y lo que se aparte de él, al extremo de su lado.
 */
export function posicionDivergente(v: number, { centro = 0, semiancho }: EscalaDivergente): number {
  if (!(semiancho > 0)) return v < centro ? 0 : v > centro ? 1 : 0.5;
  return Math.max(0, Math.min(1, 0.5 + (v - centro) / (2 * semiancho)));
}

/**
 * El color de `v` en la rampa divergente (`--div-n4…p4`, §4.2): el centro da `--div-0`; por
 * debajo, el brazo morado y por encima el naranja, interpolando en OKLab. Fuera de
 * `centro ± semiancho`, los extremos. `pasos`: los vigentes (`useTokensMapa().div`); sin
 * ellos, los del tema claro.
 */
export function colorDivergente(
  v: number,
  escala: EscalaDivergente,
  pasos: readonly string[] = RAMPA_DIVERGENTE.claro,
): string {
  return interpolarRampa(pasos, posicionDivergente(v, escala));
}

// ── Rampas de un tono elegido ──────────────────────────────────────────────────

const referencias = new Map<TemaMapa, Oklch[]>();
/** La curva de la rampa por defecto del tema en OKLCH (claridad y croma de cada paso). */
function referencia(tema: TemaMapa): Oklch[] {
  let r = referencias.get(tema);
  if (!r) {
    r = RAMPA_SECUENCIAL[tema].map((c) => oklchDe(c) ?? ([0.5, 0, 0] as const));
    referencias.set(tema, r);
  }
  return r;
}

const rampasDeTono = new Map<string, readonly string[]>();

/**
 * Nueve pasos del tono de `color` con la MISMA curva de claridad que la rampa teal del tema:
 * la usan el color propio de una consulta, el del dato y el de un partido. Así un rojo de
 * partido también va de «se funde con el fondo» a «se separa de él», en los dos temas.
 *
 * - Claridad: la de cada paso teal.
 * - Tono: el de `color`.
 * - Croma: la campana de la teal, escalada para que su pico sea el croma de `color` (un color
 *   vivo da una rampa viva; uno apagado, una apagada; un gris, una rampa de grises), y bajada
 *   lo justo para caber en sRGB.
 *
 * Un color que no se entiende devuelve la rampa por defecto del tema.
 */
export function rampaDesdeTono(color: string, tema: TemaMapa): readonly string[] {
  const clave = `${tema}|${color}`;
  const hecha = rampasDeTono.get(clave);
  if (hecha) return hecha;
  const lch = oklchDe(color);
  if (!lch) return RAMPA_SECUENCIAL[tema];
  const ref = referencia(tema);
  const picoTeal = Math.max(...ref.map(([, C]) => C));
  const escala = picoTeal > 0 ? lch[1] / picoTeal : 0;
  const h = lch[2];
  const rampa = ref.map(([L, C]) => hexDeOklab(oklabDeOklch(L, cromaEnGama(L, C * escala, h), h)));
  if (rampasDeTono.size > 256) rampasDeTono.clear();
  rampasDeTono.set(clave, rampa);
  return rampa;
}

/**
 * La rampa con que se pinta un dato o una consulta: la de un tono si hay color propio, o la
 * por defecto del tema (`porDefecto`: los `--seq-*` vigentes, que da `useTokensMapa`).
 */
export function rampaDeColor(
  color: string | null | undefined,
  tema: TemaMapa,
  porDefecto: readonly string[] = RAMPA_SECUENCIAL[tema],
): readonly string[] {
  return color ? rampaDesdeTono(color, tema) : porDefecto;
}

/** `linear-gradient` CSS que recorre los pasos de una rampa (la muestra de la leyenda). */
export function degradadoCss(pasos: readonly string[]): string {
  if (pasos.length === 0) return TRANSPARENTE;
  if (pasos.length === 1) return pasos[0];
  const paradas = pasos.map((c, i) => `${c} ${((i * 100) / (pasos.length - 1)).toFixed(2)}%`);
  return `linear-gradient(to right, ${paradas.join(", ")})`;
}
