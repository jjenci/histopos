// Textos de las fichas en servidor. Las claves `seo.*` viven en el diccionario de i18n (áreas
// `seo` de `lib/i18n/es` y `lib/i18n/en`). Este adaptador existe porque `lib/seo` y las rutas
// manejan el idioma como `string`, tal como llega de `LOCALES_SEO`.

import { t as tI18n, esLocale, type ClaveI18n } from "@/lib/i18n";
import { LOCALE_DEFECTO } from "./sitio";

type Params = Record<string, string | number>;

/** Misma firma que `t(clave, params, locale)` del diccionario de i18n; un idioma desconocido cae a español. */
export function t(clave: ClaveI18n, params: Params = {}, locale: string = LOCALE_DEFECTO): string {
  return tI18n(clave, params, esLocale(locale) ? locale : "es");
}
