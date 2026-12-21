// ─────────────────────────────────────────────────────────────────────────────
// Lo que la Tabla hace con sus filas que no depende de React: ordenar, filtrar,
// formatear y medir la columna del databar. Vivía dentro de `TablaPanel` y no tenía
// tests; aquí es puro y se prueba solo.
// ─────────────────────────────────────────────────────────────────────────────

import type { FilaAmbito } from "./projection";
import type { MetricTipo } from "./metrics";
import { t, type Locale } from "@/lib/i18n";
import { compararTexto, formatearNumero, formatearPorcentaje } from "@/lib/i18n/formato";

export type SortCol = number | "nombre";
export type Sort = { col: SortCol; dir: "asc" | "desc" } | null;

/** Celda formateada según el tipo de la métrica. Exacta: una tabla se lee comparando. */
export function fmtCelda(tipo: MetricTipo, v: number | string | null | undefined, locale: Locale = "es"): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "string") return v;
  if (tipo === "porcentaje") return formatearPorcentaje(v, locale);
  if (tipo === "entero") return formatearNumero(v, { maximumFractionDigits: 0 }, locale);
  return formatearNumero(v, { maximumFractionDigits: 2 }, locale);
}

/** Siguiente estado de ordenación al clicar una columna. */
export function alternarSort(actual: Sort, col: SortCol): Sort {
  if (actual && actual.col === col) return { col, dir: actual.dir === "asc" ? "desc" : "asc" };
  return { col, dir: col === "nombre" ? "asc" : "desc" };
}

/** Filas ordenadas (copia). Nulos y textos al final en columnas numéricas. */
export function ordenarFilas<F extends Pick<FilaAmbito, "nombre" | "valores">>(
  rows: F[],
  sort: Sort,
  locale: Locale = "es",
): F[] {
  if (!sort) return rows;
  const { col, dir } = sort;
  const arr = [...rows];
  arr.sort((a, b) => {
    let cmp: number;
    if (col === "nombre") {
      cmp = compararTexto(a.nombre, b.nombre, locale);
    } else {
      const av = a.valores[col];
      const bv = b.valores[col];
      const an = typeof av === "number" ? av : null;
      const bn = typeof bv === "number" ? bv : null;
      if (an === null && bn === null) cmp = compararTexto(String(av ?? ""), String(bv ?? ""), locale);
      else if (an === null) return 1; // nulos al final, sea cual sea la dirección
      else if (bn === null) return -1;
      else cmp = an - bn;
    }
    return dir === "asc" ? cmp : -cmp;
  });
  return arr;
}

/**
 * Qué sujetos van FIJADOS bajo la cabecera y cuáles se INTERCALAN entre las filas.
 *
 * Los grupos del usuario son comparables con las ubicaciones: si la tabla se ordena
 * por un valor, el grupo tiene que caer donde su valor lo ponga («mi grupo produce
 * más que Madrid y menos que Cataluña»). Por nombre, o sin ordenar, no hay nada que
 * comparar y se quedan arriba, donde se encuentran. El total del ámbito y el mundo
 * son referencias, no competidores: siempre fijados.
 */
export function repartirSujetos<F extends Pick<FilaAmbito, "sujeto">>(
  filasSujetos: F[],
  sort: Sort,
): { fijadas: F[]; intercaladas: F[] } {
  const porValor = !!sort && sort.col !== "nombre";
  if (!porValor) return { fijadas: filasSujetos, intercaladas: [] };
  const esGrupo = (f: F) => f.sujeto?.tipo === "grupo";
  return {
    fijadas: filasSujetos.filter((f) => !esGrupo(f)),
    intercaladas: filasSujetos.filter(esGrupo),
  };
}

/** Texto sin acentos ni mayúsculas, para comparar lo que teclea el usuario. */
export function normalizarTexto(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/** Filas cuyo nombre (o código) contiene `texto`, ignorando acentos y mayúsculas. */
export function filtrarFilas<F extends Pick<FilaAmbito, "nombre" | "clave">>(rows: F[], texto: string): F[] {
  const q = normalizarTexto(texto);
  if (!q) return rows;
  return rows.filter((r) => normalizarTexto(r.nombre).includes(q) || normalizarTexto(r.clave).includes(q));
}

/** Mayor |valor| de una columna numérica (para el databar); 0 si no hay números. */
export function maxAbsColumna(rows: Array<Pick<FilaAmbito, "valores">>, col: number): number {
  let m = 0;
  for (const r of rows) {
    const v = r.valores[col];
    if (typeof v === "number" && Math.abs(v) > m) m = Math.abs(v);
  }
  return m;
}

/**
 * Filas a CSV: cabecera + una fila por elemento, valores crudos (sin formatear). El de una medida
 * categórica sale con la ETIQUETA de su categoría (`FilaAmbito.categorias`), nunca con su valor
 * interno.
 */
export function filasACsv(
  cabeceras: string[],
  rows: Array<Pick<FilaAmbito, "nombre" | "valores" | "categorias">>,
  locale: Locale = "es",
): { header: string[]; rows: Array<Array<string | number>> } {
  return {
    header: [t("nucleo.tabla.territorio", undefined, locale), ...cabeceras],
    rows: rows.map((r) => [
      r.nombre,
      ...r.valores.map((v, i) => (v === null ? "" : (r.categorias?.[i]?.etiqueta ?? v))),
    ]),
  };
}
