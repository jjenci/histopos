// Los metadatos de las páginas legales: título, descripción y canónica. El texto legal es el
// mismo en los dos árboles (en español), así que la canónica es siempre la ruta en español.

import type { Metadata } from "next";
import { PAGINAS_LEGALES, type ClavePaginaLegal } from "@/lib/core/identidad";
import { t, type Locale } from "@/lib/i18n";
import { urlSitio } from "@/lib/seo/sitio";

export function metadatosLegal(clave: ClavePaginaLegal, locale: Locale = "es"): Metadata {
  const ruta = PAGINAS_LEGALES.find((p) => p.clave === clave)!.ruta;
  const sitio = urlSitio();
  return {
    title: `${t(`legal.${clave}.titulo`, {}, locale)} | ${t("seo.sitio", {}, locale)}`,
    description: t(`legal.${clave}.descripcion`, {}, locale),
    ...(sitio ? { alternates: { canonical: `${sitio}${ruta}` } } : { robots: { index: false, follow: true } }),
  };
}

/** La fecha de hoy, para «generado el»: en el servidor, en UTC. */
export function hoyIso(): string {
  return new Date().toISOString().slice(0, 10);
}
