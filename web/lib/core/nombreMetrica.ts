/**
 * Cómo se llama una MÉTRICA allí donde se pinta: la leyenda del mapa, la ficha, la
 * cabecera del CSV exportado.
 *
 * `metricLabel` no sabe nada del catálogo y, para un indicador, devuelve «Indicador
 * pib»: con el PIB per cápita en el mapa, la leyenda y el fichero no decían ni qué
 * dato ni qué expresión. Aquí un indicador se nombra con el catálogo y su expresión
 * (`etiquetaIndicador`: «PIB PPA per cápita», «Población · Total · estimación
 * histórica»), y todo lo demás con `metricLabel`.
 */

import { partirClaveEfectiva } from "./claveIndicador";
import { etiquetaIndicador } from "./etiquetaIndicador";
import { metricLabel } from "./metrics";
import { nombreFormula } from "./formula";
import type { QueryMetric } from "@/lib/store/types";
import type { IndicadorDisponible } from "@/lib/types";
import type { Locale } from "@/lib/i18n";

type Catalogo = ReadonlyArray<Pick<IndicadorDisponible, "codigo" | "nombre" | "expresiones">>;

/** Nombre de una métrica: el del catálogo con su expresión si es un indicador. */
export function nombreMetrica(m: QueryMetric, indicadores: Catalogo, locale: Locale = "es"): string {
  if (m.kind === "formula") return nombreFormula(m.formula, indicadores, locale);
  if (m.kind === "indicador") {
    const ind = indicadores.find((i) => i.codigo === m.codigo);
    if (ind) return etiquetaIndicador(ind, m.dimensiones, locale);
  }
  return metricLabel(m, locale);
}

/**
 * Nombre de un indicador a partir de su CLAVE EFECTIVA (`pib#normalizacion=per_capita,…`),
 * que es como va indexado `item.indicadores`. `null` si el catálogo no lo conoce.
 */
export function nombreDeClave(clave: string, indicadores: Catalogo, locale: Locale = "es"): string | null {
  const { codigo, dimensiones } = partirClaveEfectiva(clave);
  const ind = indicadores.find((i) => i.codigo === codigo);
  return ind ? etiquetaIndicador(ind, dimensiones, locale) : null;
}
