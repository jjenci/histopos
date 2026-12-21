/**
 * El idioma en la URL: el español va sin prefijo (`/explorador`) y el inglés con él
 * (`/en/explorador`). Puro, sin `next` ni React: lo usan la puerta de acceso (`lib/core/acceso.ts`),
 * el proxy, el servidor y los envoltorios de navegación del cliente.
 */

export const LOCALES = ["es", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const LOCALE_DEFECTO: Locale = "es";

export function esLocale(valor: string | null | undefined): valor is Locale {
  return valor === "es" || valor === "en";
}

const tienePrefijoEn = (ruta: string) => ruta === "/en" || ruta.startsWith("/en/") || ruta.startsWith("/en?") || ruta.startsWith("/en#");

/** El idioma de una ruta, por su prefijo. */
export function localeDeRuta(pathname: string | null | undefined): Locale {
  return pathname && tienePrefijoEn(pathname) ? "en" : "es";
}

/** La ruta sin el prefijo de idioma: `/en/admin` → `/admin`; `/en` → `/`. */
export function sinPrefijoLocale(pathname: string): string {
  if (!tienePrefijoEn(pathname)) return pathname;
  const resto = pathname.slice(3);
  return resto === "" ? "/" : resto.startsWith("/") ? resto : `/${resto}`;
}

/**
 * La ruta interna con el prefijo de `locale`. Idempotente (una ruta ya prefijada se queda
 * igual: el `destino` de `/acceso` puede traerlo) y solo toca rutas de esta app: ni `/api`,
 * que no va por idioma, ni URL absolutas, ni `//host`, ni anclas o queries relativas.
 */
export function rutaLocal(ruta: string, locale: Locale): string {
  if (locale === LOCALE_DEFECTO) return ruta;
  if (!ruta.startsWith("/") || ruta.startsWith("//") || ruta.startsWith("/\\")) return ruta;
  if (ruta === "/api" || ruta.startsWith("/api/") || ruta.startsWith("/_next/")) return ruta;
  if (tienePrefijoEn(ruta)) return ruta;
  return ruta === "/" ? "/en" : ruta.startsWith("/?") || ruta.startsWith("/#") ? `/en${ruta.slice(1)}` : `/en${ruta}`;
}

/** La misma ruta en otro idioma: el `href` del selector, con su query. */
export function rutaEnIdioma(ruta: string, locale: Locale): string {
  return rutaLocal(sinPrefijoLocale(ruta), locale);
}
