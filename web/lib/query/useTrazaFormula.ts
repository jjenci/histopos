"use client";

// Lo que la traza de una fórmula necesita saber de fuera del item (nombre, unidad,
// periodo mostrado, fuente servida y si hay edición de cada operando), montado UNA
// vez por superficie. La traza misma se calcula bajo demanda (`trazarFormula`): en el
// hover, en la fila del Inspector y en las filas visibles de la Tabla, nunca por celda.

import { useCallback, useMemo } from "react";
import { useIndicadores } from "./useIndicadores";
import { useOverridesIndicador } from "./useIndicadorData";
import {
  claveBaseDeRanura,
  nombreOperando,
  trazarFormula,
  unidadDesdeCatalogo,
  type Formula,
  type MetaTraza,
  type TrazaFormula,
} from "@/lib/core/formula";
import { codigoOficial } from "@/lib/core/ambito";
import { leerOverride } from "@/lib/core/overrides";
import type { IndicadorDisponible } from "@/lib/types";
import type { Fila } from "@/lib/core/fila";
import { useLocale } from "@/lib/i18n/navegacion";
import type { Locale } from "@/lib/i18n";

/** Nombre legible de un `source_id` según el catálogo (dataset y edición). */
export function nombreDeSourceId(sourceId: string, fichas: readonly IndicadorDisponible[]): string {
  for (const f of fichas) {
    const x = f.fuentes.find((y) => y.sourceId === sourceId);
    if (x) return `${x.datasetNombre ?? x.nombre}${x.vintage && x.vintage !== "continuo" ? ` ${x.vintage}` : ""}`;
  }
  return sourceId;
}

/** `MetaTraza` para una ubicación, pura (la usan el hook y los tests). */
export function metaTraza(
  fichas: readonly IndicadorDisponible[],
  periodoByCodigo: ReadonlyMap<string, string | null>,
  fuenteResueltaByCodigo: ReadonlyMap<string, string | null>,
  overridesUbicacion?: Record<string, number>,
  locale: Locale = "es",
): MetaTraza {
  return {
    nombreDe: (op) => nombreOperando(op, fichas, locale),
    unidadDe: unidadDesdeCatalogo(fichas),
    periodoDe: (clave) => periodoByCodigo.get(clave) ?? null,
    fuenteDe: (clave) => {
      const sid = fuenteResueltaByCodigo.get(clave);
      return sid ? nombreDeSourceId(sid, fichas) : null;
    },
    editadoDe: (clave) =>
      leerOverride(overridesUbicacion, claveBaseDeRanura(clave), periodoByCodigo.get(clave) ?? null) !== undefined,
  };
}

/** Devuelve `trazar(item, formula)` con el catálogo, los periodos, las fuentes y las ediciones. */
export function useTrazaFormula(
  periodoByCodigo: ReadonlyMap<string, string | null>,
  fuenteResueltaByCodigo: ReadonlyMap<string, string | null>,
): (item: Fila, f: Formula) => TrazaFormula {
  const locale = useLocale();
  const { indicadores } = useIndicadores();
  const overrides = useOverridesIndicador();
  const base = useMemo(
    () => metaTraza(indicadores, periodoByCodigo, fuenteResueltaByCodigo, undefined, locale),
    [indicadores, periodoByCodigo, fuenteResueltaByCodigo, locale],
  );
  return useCallback(
    (item, f) => {
      const cod = item.clave.trim();
      const ov = overrides[cod] ?? overrides[codigoOficial(cod)];
      const meta = ov ? metaTraza(indicadores, periodoByCodigo, fuenteResueltaByCodigo, ov, locale) : base;
      return trazarFormula(item, f, meta, locale);
    },
    [base, overrides, indicadores, periodoByCodigo, fuenteResueltaByCodigo, locale],
  );
}
