// ─────────────────────────────────────────────────────────────────────────────
// La URL pública del sitio y las URL canónicas de las fichas.
//
// `SITE_URL` es una variable de SERVIDOR leída en runtime, a propósito no
// `NEXT_PUBLIC_*`: esa se incrusta al compilar y la imagen Docker se construye sin
// entorno. Sin ella (o inválida) el sitio NO se indexa: ver `docs/seo.md`.
//
// Puro: sin BD ni React, para que metadatos, robots y sitemap lean lo mismo.
// ─────────────────────────────────────────────────────────────────────────────

/** Idiomas con ficha propia. Con más de uno salen los `alternates.languages`. */
export const LOCALES_SEO: readonly string[] = ["es", "en"];
export const LOCALE_DEFECTO = "es";

/**
 * El origen del sitio sin barra final (`https://datamaps.example`), o `null` si la
 * variable falta o no es una URL http(s). Cualquier ruta o query que lleve se descarta:
 * el sitio vive en la raíz del dominio.
 */
export function urlSitio(valor: string | undefined | null = process.env.SITE_URL): string | null {
  const v = valor?.trim();
  if (!v) return null;
  try {
    const u = new URL(v);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.origin;
  } catch {
    return null;
  }
}

/** `entidad:iso_3166_1_alpha3:ESP` para un segmento de ruta: los `:` se quedan legibles. */
export function urnAPathCanonico(urn: string): string {
  return encodeURIComponent(urn).replace(/%3A/gi, ":");
}

/** El urn de un segmento de ruta; si está mal codificado, tal cual. */
export function decodificarUrn(urn: string): string {
  try {
    return decodeURIComponent(urn);
  } catch {
    return urn;
  }
}

/** Prefijo de ruta de un idioma: el de defecto no lleva (`/explorador`), los demás sí (`/en/explorador`). */
export function prefijoLocale(locale: string): string {
  return locale === LOCALE_DEFECTO ? "" : `/${locale}`;
}

/** Ruta (sin dominio) de la ficha de un urn en un idioma. */
export function pathFicha(urn: string, locale: string = LOCALE_DEFECTO): string {
  return `${prefijoLocale(locale)}/explorador/${urnAPathCanonico(urn)}`;
}

/** URL absoluta de la ficha, o `null` sin `SITE_URL`. */
export function urlFicha(urn: string, locale: string = LOCALE_DEFECTO, sitio: string | null = urlSitio()): string | null {
  return sitio ? `${sitio}${pathFicha(urn, locale)}` : null;
}

/** Ruta (sin dominio) de la imagen OpenGraph de una ficha: `…/entidad:iso_3166_1_alpha3:ESP/og.png`. */
export function pathImagenOg(urn: string, locale: string = LOCALE_DEFECTO): string {
  return `${pathFicha(urn, locale)}/og.png`;
}

/** URL absoluta de la imagen OpenGraph (`og:image` la exige absoluta), o `null` sin `SITE_URL`. */
export function urlImagenOg(urn: string, locale: string = LOCALE_DEFECTO, sitio: string | null = urlSitio()): string | null {
  return sitio ? `${sitio}${pathImagenOg(urn, locale)}` : null;
}

/** Medidas de la imagen OpenGraph (1,91:1, la que reconocen todas las redes). */
export const OG_ANCHO = 1200;
export const OG_ALTO = 630;
