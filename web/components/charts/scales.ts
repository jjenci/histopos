// ─────────────────────────────────────────────────────────────────────────────
// Utilidades PURAS de escalado para el toolkit de gráficos SVG (sin dependencias).
// Reutilizadas por LineChart/BarChart/ScatterChart. Testables en aislamiento.
// ─────────────────────────────────────────────────────────────────────────────

/** Redondea un rango a un número "bonito" (1·10ⁿ, 2·10ⁿ, 5·10ⁿ). */
function niceNum(range: number, round: boolean): number {
  if (range <= 0) return 1;
  const exp = Math.floor(Math.log10(range));
  const f = range / Math.pow(10, exp);
  let nf: number;
  if (round) {
    nf = f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10;
  } else {
    nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
  }
  return nf * Math.pow(10, exp);
}

/** Limpia el ruido de coma flotante de un valor de tick a `step`. */
function clean(v: number, step: number): number {
  const decimals = Math.max(0, -Math.floor(Math.log10(step)) + 1);
  return Number(v.toFixed(Math.min(12, decimals)));
}

export interface NiceScale {
  /** Mínimo "bonito" del dominio. */
  min: number;
  /** Máximo "bonito" del dominio. */
  max: number;
  /** Valores de tick, de `min` a `max` (incluidos). */
  ticks: number[];
}

/**
 * Calcula un dominio + ticks "redondos" para un eje, dado el rango de datos
 * [dataMin, dataMax] y un número objetivo de ticks. Robusto a rango nulo.
 */
export function niceScale(dataMin: number, dataMax: number, count = 5): NiceScale {
  let lo = Math.min(dataMin, dataMax);
  let hi = Math.max(dataMin, dataMax);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { min: 0, max: 1, ticks: [0, 1] };
  if (lo === hi) {
    // Rango nulo: expandir alrededor del valor.
    const pad = Math.abs(lo) > 0 ? Math.abs(lo) * 0.5 : 1;
    lo -= pad;
    hi += pad;
  }
  const n = Math.max(2, count);
  const range = niceNum(hi - lo, false);
  const step = niceNum(range / (n - 1), true);
  const min = Math.floor(lo / step) * step;
  const max = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let v = min; v <= max + step * 0.5; v += step) ticks.push(clean(v, step));
  return { min, max, ticks };
}

/** Banda apilada de una serie en un punto: del baseline `y0` al tope `y1`. */
export interface StackBand {
  y0: number;
  y1: number;
}

/**
 * Apila series por punto X. `series[s][x]` = valor (null → 0 a efectos de apilado).
 * Devuelve `bands[s][x] = { y0, y1 }`. Con `normalize`, cada columna X se escala a
 * 1 (modo 100 %); las columnas con total 0 quedan en 0.
 */
export function stackSeries(
  series: Array<Array<number | null>>,
  opts: { normalize?: boolean } = {},
): StackBand[][] {
  const nSeries = series.length;
  if (nSeries === 0) return [];
  const nX = series[0]?.length ?? 0;
  const totals = new Array<number>(nX).fill(0);
  if (opts.normalize) {
    for (let x = 0; x < nX; x++) {
      let t = 0;
      for (let s = 0; s < nSeries; s++) t += Math.max(0, series[s][x] ?? 0);
      totals[x] = t;
    }
  }
  const bands: StackBand[][] = series.map(() => new Array<StackBand>(nX));
  const acc = new Array<number>(nX).fill(0);
  for (let s = 0; s < nSeries; s++) {
    for (let x = 0; x < nX; x++) {
      const raw = Math.max(0, series[s][x] ?? 0);
      const v = opts.normalize ? (totals[x] > 0 ? raw / totals[x] : 0) : raw;
      const y0 = acc[x];
      const y1 = y0 + v;
      bands[s][x] = { y0, y1 };
      acc[x] = y1;
    }
  }
  return bands;
}

// ─────────────────────────────────────────────────────────────────────────────
// Márgenes de los ejes a la medida de sus rótulos
// ─────────────────────────────────────────────────────────────────────────────

/** Cuerpo de los rótulos de los ejes: `text-2xs`, el mínimo de la escala (§4.3). */
export const FUENTE_EJE = 11;

/**
 * Ancho aproximado de un rótulo de eje, en px, sin medir el DOM: en Geist las cifras
 * tabulares, el punto y la coma (lo que más sale en un eje) rondan 0,6 em.
 */
export function anchoRotulo(texto: string, fuente = FUENTE_EJE): number {
  return texto.length * fuente * 0.6;
}

function maximoAncho(rotulos: readonly string[]): number {
  let max = 0;
  for (const r of rotulos) max = Math.max(max, anchoRotulo(r));
  return max;
}

/**
 * Margen izquierdo para que el rótulo Y más largo se lea entero: su ancho, los 6 px que lo
 * separan del eje, 4 de aire y la `reserva` de la izquierda (el título girado de Dispersión).
 * Nunca baja de `minimo` (el margen fijo de siempre: los ejes cortos no cambian).
 */
export function margenEjeY(
  rotulos: readonly string[],
  { minimo = 52, maximo = 120, reserva = 0 }: { minimo?: number; maximo?: number; reserva?: number } = {},
): number {
  return Math.round(Math.min(maximo, Math.max(minimo, maximoAncho(rotulos) + 10 + reserva)));
}

/**
 * Margen inferior para los rótulos X girados −45°: arrancan 12 px bajo el eje y bajan
 * sen 45° de su ancho, más el descendente. Nunca baja de `minimo` (el de siempre).
 */
export function margenEjeX(
  rotulos: readonly string[],
  { minimo = 42, maximo = 96 }: { minimo?: number; maximo?: number } = {},
): number {
  return Math.round(Math.min(maximo, Math.max(minimo, 12 + maximoAncho(rotulos) * Math.SQRT1_2 + 4)));
}
