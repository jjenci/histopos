/**
 * `t()`: textos por clave, sin React ni `window` (sirve en el núcleo puro, en servidor y
 * en cliente). Cero dependencias.
 *
 * NO hay locale global: el idioma va siempre como parámetro (defecto `"es"`), porque un
 * estado global en servidor se compartiría entre peticiones. En un componente, `useT()`
 * de `./navegacion` ya lo lleva puesto.
 *
 * Solo `es` viaja siempre. `en` se registra desde el árbol `/en` (`./en/registro`), para que
 * quien usa la web en español no descargue el diccionario inglés.
 */
import { es } from "./es";
import type { DeepString, Rutas, SinPlural } from "./tipos";

/** Forma de un diccionario: mismas claves, valores `string`. */
export type Diccionario = DeepString<typeof es>;

export type { Locale } from "./rutas";
import type { Locale } from "./rutas";

/** Rutas hoja del diccionario, con los sufijos de plural quitados. */
export type ClaveI18n = SinPlural<Rutas<typeof es>>;

export type ParamsI18n = { count?: number } & Record<string, string | number | undefined>;

export const DICCIONARIOS: Partial<Record<Locale, Diccionario>> & { es: Diccionario } = { es };

/** Pone a disposición de `t()` el diccionario de un idioma. Idempotente. */
export function registrarDiccionario(locale: Locale, diccionario: Diccionario): void {
  DICCIONARIOS[locale] = diccionario;
}

function buscar(dic: unknown, clave: string): string | undefined {
  let nodo: unknown = dic;
  for (const parte of clave.split(".")) {
    if (typeof nodo !== "object" || nodo === null) return undefined;
    nodo = (nodo as Record<string, unknown>)[parte];
  }
  return typeof nodo === "string" ? nodo : undefined;
}

function plantilla(dic: Diccionario, clave: string, count: number | undefined, locale: string): string | undefined {
  if (count !== undefined) {
    let categoria = "other";
    try {
      categoria = new Intl.PluralRules(locale).select(count);
    } catch {
      /* locale inválido: _other */
    }
    const plural = buscar(dic, `${clave}_${categoria}`) ?? buscar(dic, `${clave}_other`);
    if (plural !== undefined) return plural;
  }
  return buscar(dic, clave);
}

/**
 * ¿Es `clave` una clave del diccionario español (el que siempre está), sin plural? Para las
 * claves que llegan como dato y no pasan por `tsc` (`lib/config/vistasSistema.json`).
 */
export function esClaveI18n(clave: unknown): clave is ClaveI18n {
  return typeof clave === "string" && buscar(es, clave) !== undefined;
}

/**
 * Traduce `clave`. Fallback en ejecución: locale pedido, luego `es`, luego la propia
 * clave. Nunca lanza. Un `{x}` sin parámetro queda visible.
 */
export function t(clave: ClaveI18n, params?: ParamsI18n, locale: Locale = "es"): string {
  const count = params?.count;
  const texto =
    plantilla(DICCIONARIOS[locale] ?? es, clave, count, locale) ??
    plantilla(es, clave, count, "es") ??
    clave;
  if (!params) return texto;
  return texto.replace(/\{(\w+)\}/g, (m, nombre: string) => {
    const v = params[nombre];
    return v === undefined ? m : String(v);
  });
}

/**
 * El idioma de la página, leído de `<html lang>`. **Solo fuera del render** (avisos, manejadores
 * del mapa, `getState()`): en servidor no hay documento y daría `es` también bajo `/en`. Es fiable
 * porque cambiar de idioma recarga la página: cada árbol tiene su propio layout raíz.
 */
export function localeDelDocumento(): Locale {
  if (typeof document === "undefined") return "es";
  return document.documentElement.lang === "en" ? "en" : "es";
}

export { formatearNumero, formatearFecha } from "./formato";
export { LOCALES, LOCALE_DEFECTO, esLocale, localeDeRuta, rutaEnIdioma, rutaLocal, sinPrefijoLocale } from "./rutas";
