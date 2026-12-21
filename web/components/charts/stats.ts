// ─────────────────────────────────────────────────────────────────────────────
// Estadística PURA para el toolkit de gráficos (correlación + recta de regresión).
// Extraído de ScatterPanel para reutilizar y testear.
// ─────────────────────────────────────────────────────────────────────────────

import { formatearNumero, t, type ClaveI18n, type Locale } from "@/lib/i18n";

export interface Punto {
  x: number;
  y: number;
}

/** Coeficiente de correlación de Pearson sobre los pares (x, y). null si no aplica. */
export function pearson(pts: Punto[]): number | null {
  const n = pts.length;
  if (n < 2) return null;
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
  for (const { x, y } of pts) {
    sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
  }
  const cov = n * sxy - sx * sy;
  const dx = n * sxx - sx * sx;
  const dy = n * syy - sy * sy;
  if (dx <= 0 || dy <= 0) return null;
  return cov / Math.sqrt(dx * dy);
}

export interface Recta {
  /** Pendiente. */
  m: number;
  /** Ordenada en el origen. */
  b: number;
}

/** Recta de mínimos cuadrados y = m·x + b. null si no hay varianza en x. */
export function linregress(pts: Punto[]): Recta | null {
  const n = pts.length;
  if (n < 2) return null;
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const { x, y } of pts) {
    sx += x; sy += y; sxx += x * x; sxy += x * y;
  }
  const denom = n * sxx - sx * sx;
  if (denom === 0) return null;
  const m = (n * sxy - sx * sy) / denom;
  const b = (sy - m * sx) / n;
  return { m, b };
}

/**
 * Etiqueta cualitativa de la fuerza de una correlación |r|. Es un valor, no un texto: para
 * pintarla, `CLAVE_FUERZA`.
 */
export function fuerzaCorrelacion(r: number): "fuerte" | "moderada" | "débil" {
  const a = Math.abs(r);
  return a >= 0.7 ? "fuerte" : a >= 0.4 ? "moderada" : "débil";
}

export const CLAVE_FUERZA: Record<ReturnType<typeof fuerzaCorrelacion>, ClaveI18n> = {
  fuerte: "analisis.fuerza.fuerte",
  moderada: "analisis.fuerza.moderada",
  débil: "analisis.fuerza.debil",
};

// ─────────────────────────────────────────────────────────────────────────────
// Resumen en texto (la `figcaption` de cada gráfico, §9.2): lo que el gráfico dice, para
// quien no lo ve. Puro: los textos salen del diccionario y las cifras con el `format` del eje.
// ─────────────────────────────────────────────────────────────────────────────

/** Lo que el resumen necesita de una serie: su nombre y un valor por posición del eje X. */
export interface SerieResumible {
  label: string;
  values: ReadonlyArray<number | null>;
}

function conTitulo(titulo: string | undefined, texto: string): string {
  return titulo ? `${titulo}. ${texto}` : texto;
}

/**
 * Resumen de unas series sobre un eje X: el tramo del eje, y por serie su primer y último
 * valor, el máximo y el mínimo, cada uno con su posición («España: 46,4 M en 2015 y 48,1 M en
 * 2023; máximo 48,1 M en 2023, mínimo 46,4 M en 2015.»). Los huecos (`null`) no cuentan.
 */
export function resumirSerie(
  xLabels: readonly string[],
  series: readonly SerieResumible[],
  format: (v: number) => string,
  titulo?: string,
  locale: Locale = "es",
): string {
  const conDato = series.some((s) => s.values.some((v) => v != null));
  if (!conDato || xLabels.length === 0) return conTitulo(titulo, t("graficos.resumen.sinDatos", undefined, locale));
  const partes = [
    t(
      "graficos.resumen.cabecera",
      {
        count: series.length,
        desde: xLabels[0],
        hasta: xLabels[xLabels.length - 1],
      },
      locale,
    ),
  ];
  for (const s of series) {
    const idx: number[] = [];
    s.values.forEach((v, i) => {
      if (v != null && Number.isFinite(v)) idx.push(i);
    });
    if (idx.length === 0) {
      partes.push(t("graficos.resumen.serieVacia", { serie: s.label }, locale));
      continue;
    }
    const valor = (i: number) => s.values[i] as number;
    if (idx.length === 1) {
      partes.push(
        t("graficos.resumen.seriePunto", { serie: s.label, valor: format(valor(idx[0])), x: xLabels[idx[0]] }, locale),
      );
      continue;
    }
    let iMax = idx[0];
    let iMin = idx[0];
    for (const i of idx) {
      if (valor(i) > valor(iMax)) iMax = i;
      if (valor(i) < valor(iMin)) iMin = i;
    }
    const iIni = idx[0];
    const iFin = idx[idx.length - 1];
    partes.push(
      t(
        "graficos.resumen.serie",
        {
          serie: s.label,
          inicio: format(valor(iIni)),
          xInicio: xLabels[iIni],
          fin: format(valor(iFin)),
          xFin: xLabels[iFin],
          max: format(valor(iMax)),
          xMax: xLabels[iMax],
          min: format(valor(iMin)),
          xMin: xLabels[iMin],
        },
        locale,
      ),
    );
  }
  return conTitulo(titulo, partes.join(" "));
}

/**
 * Resumen de una nube de puntos (§6.6: «Correlación r = 0,62 entre …»): cuántos puntos, qué
 * se cruza con qué y, si se puede calcular, la correlación con su fuerza.
 */
export function resumirDispersion(pts: readonly Punto[], ejeX: string, ejeY: string, locale: Locale = "es"): string {
  if (pts.length === 0) return t("graficos.resumen.sinDatos", undefined, locale);
  const partes = [t("graficos.resumen.dispersion", { count: pts.length, ejeX, ejeY }, locale)];
  const r = pearson([...pts]);
  if (r !== null) {
    partes.push(
      t(
        "graficos.resumen.correlacion",
        {
          r: formatearNumero(r, { minimumFractionDigits: 2, maximumFractionDigits: 2 }, locale),
          fuerza: t(CLAVE_FUERZA[fuerzaCorrelacion(r)], undefined, locale),
        },
        locale,
      ),
    );
  }
  return partes.join(" ");
}
