// El nombre de un método de reparto en el idioma de la página (Reparto y las reglas de
// Escenarios): el del vocabulario electoral de la BD (`elections.vocabulario`, fase 5, P5), con su
// inglés de `meta.traduccion`. Sin el catálogo todavía, la etiqueta del motor (`APPORTION_METHODS`).

import type { Locale } from "@/lib/i18n";
import { entradaVocabulario } from "../catalogo";
import { APPORTION_METHODS, type ApportionMethod } from "../motor/apportion";
import { etiquetaMetodoRegla } from "../rotulos";

/** El nombre de un método de reparto en el idioma de la página. */
export function etiquetaMetodo(metodo: ApportionMethod, locale: Locale): string {
  return entradaVocabulario("metodo", metodo) ? etiquetaMetodoRegla(metodo, locale) : APPORTION_METHODS[metodo].label;
}
