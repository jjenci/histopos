/**
 * Cómo se llama una EXPRESIÓN de un indicador allí donde el espacio es corto: la
 * cabecera de una columna de la Tabla, una opción del `MetricPicker`.
 *
 * Desde la migración 088 «PIB per cápita» no es un indicador sino el `pib` con
 * `normalizacion=per_capita`. Si la cabecera solo pone el nombre del catálogo,
 * dos columnas con distinta expresión se llaman las dos «PIB». La regla:
 *
 *   - La expresión por defecto (o ninguna) se llama como el indicador: «PIB».
 *   - Si hay una expresión destacada (`destacadas.ts`) con exactamente esa expresión, su
 *     rótulo: «PIB per cápita».
 *   - Si no, el nombre y la expresión: «PIB · Total · PPA · precios constantes…».
 */

import { claveEfectiva, type Dimensiones } from "./claveIndicador";
import { destacadaDe } from "./destacadas";
import type { Locale } from "@/lib/i18n";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import { rotuloExpresionEn } from "./rotuloExpresion";

type IndicadorEtiquetable = {
  codigo: string;
  nombre: string;
  expresiones?: ReadonlyArray<{ dimensiones: Record<string, string>; label: string }>;
};

/** JSON canónico de unas dimensiones: el mismo que `IndicadorExpresion.clave`. */
export function claveDimensiones(dims: Dimensiones | null | undefined): string {
  if (!dims) return "";
  return JSON.stringify(dims, Object.keys(dims).sort());
}

/** Nombre corto de una expresión concreta, sin el nombre del indicador: «PIB PPA»
 *  si es un atajo, el rótulo de la expresión («Per cápita · PPA · int$») si no. */
export function etiquetaExpresion(
  codigo: string,
  expresion: { dimensiones: Record<string, string>; label: string },
  locale: Locale = "es",
): string {
  return (
    destacadaDe(codigo, expresion.dimensiones, locale)?.rotulo ??
    rotuloExpresionEn(expresion.dimensiones, [expresion.dimensiones], expresion.label, locale)
  );
}

/** Nombre de un indicador CON su expresión, para cabeceras y leyendas. */
export function etiquetaIndicador(
  ind: IndicadorEtiquetable,
  dims: Dimensiones | null | undefined,
  locale: Locale = "es",
): string {
  const nombre = etiquetaCatalogo("indicador", ind.codigo, "nombre", ind.nombre, locale);
  if (claveEfectiva(ind.codigo, dims) === ind.codigo) return nombre;
  const destacada = destacadaDe(ind.codigo, dims, locale);
  if (destacada) return destacada.rotulo;
  const clave = claveDimensiones(dims);
  const expresion = ind.expresiones?.find((x) => claveDimensiones(x.dimensiones) === clave);
  if (!expresion) return nombre;
  const lista = (ind.expresiones ?? []).map((x) => x.dimensiones);
  return `${nombre} · ${rotuloExpresionEn(expresion.dimensiones, lista, expresion.label, locale)}`;
}
