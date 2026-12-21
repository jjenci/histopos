// ─────────────────────────────────────────────────────────────────────────────
// Los metadatos de una ficha pública (`generateMetadata`), puros: reciben lo ya cargado y
// devuelven el objeto de Next. Con `SITE_URL` salen canonical, `og:url` y, si la entidad
// entra en la política, `index`; sin ella, ni canonical ni `og:url` y `noindex,follow` (un
// canonical relativo no es fiable y no se indexa por la IP ni por un túnel). Con ambas, y solo
// entonces, se anuncia además la imagen OpenGraph de la ficha (`og.png`).
// ─────────────────────────────────────────────────────────────────────────────

import type { Metadata } from "next";
import { LOCALES_SEO, LOCALE_DEFECTO, OG_ALTO, OG_ANCHO, urlFicha, urlImagenOg, urlSitio } from "./sitio";
import { t } from "./textos";

export const TITULO_MAX = 60;
export const DESCRIPCION_MAX = 160;

export interface DatoMeta {
  indicador: string;
  valor: number;
  unidad: string;
  periodo: string;
}

export interface EntradaMetadatos {
  nombre: string;
  /** Nivel según la cartografía («Provincia»), o `null` si ninguna lo bautiza. */
  nivel: string | null;
  padre: string | null;
  datos: readonly DatoMeta[];
  fuente: string | null;
  /** ¿La política de indexado deja esta ficha entrar? */
  indexable: boolean;
  /** Urn por código con el que se nombra (`entidad:iso_3166_1_alpha3:ESP`). */
  urnCanonico: string | null;
  locale?: string;
  /** Origen del sitio ya normalizado; por defecto, el de `SITE_URL`. */
  sitio?: string | null;
  locales?: readonly string[];
}

/** Corta en el último espacio antes de `max` y añade «…»; no toca lo que ya cabe. */
export function acotar(texto: string, max: number): string {
  const limpio = texto.replace(/\s+/g, " ").trim();
  if (limpio.length <= max) return limpio;
  const corte = limpio.slice(0, max - 1);
  const espacio = corte.lastIndexOf(" ");
  return `${(espacio > max * 0.6 ? corte.slice(0, espacio) : corte).replace(/[\s,.;:]+$/, "")}…`;
}

/** Un valor legible: separador de miles, hasta dos decimales si es pequeño, y su unidad. */
export function formatearValor(valor: number, unidad: string, locale = LOCALE_DEFECTO): string {
  const n = new Intl.NumberFormat(locale, { maximumFractionDigits: Math.abs(valor) >= 100 ? 0 : 2 }).format(valor);
  const u = unidad.trim();
  // El tanto por ciento va pegado en inglés: `3.14%`, `3.14% of GDP`.
  if (locale !== LOCALE_DEFECTO && u.startsWith("%")) return `${n}${u}`;
  return u ? `${n} ${u}` : n;
}

/** El `og:locale` de cada idioma (formato `idioma_TERRITORIO`). */
const OG_LOCALE: Record<string, string> = { es: "es_ES", en: "en_US" };

export function tituloFicha(nombre: string, nivel: string | null, locale = LOCALE_DEFECTO): string {
  const sitio = t("seo.sitio", {}, locale);
  const sufijo = `${t("seo.titulo.sufijo", {}, locale)} | ${sitio}`;
  const conNivel = (n: string) => (nivel ? `${n} (${nivel.toLocaleLowerCase(locale)}) · ${sufijo}` : `${n} · ${sufijo}`);
  const completo = conNivel(nombre);
  if (completo.length <= TITULO_MAX) return completo;
  // Primero se cede el nivel; si aún no cabe, se acorta el nombre.
  const sinNivel = `${nombre} · ${sufijo}`;
  if (sinNivel.length <= TITULO_MAX) return sinNivel;
  return `${acotar(nombre, Math.max(8, TITULO_MAX - sufijo.length - 3))} · ${sufijo}`;
}

export function descripcionFicha(e: Pick<EntradaMetadatos, "nombre" | "nivel" | "padre" | "datos" | "fuente">, locale = LOCALE_DEFECTO): string {
  if (e.datos.length === 0) {
    const generica = t("seo.descripcion.generica", { nombre: e.nombre }, locale);
    return acotar(generica, DESCRIPCION_MAX);
  }
  const nivel = (e.nivel ?? t("seo.nivel.defecto", {}, locale)).toLocaleLowerCase(locale);
  const dePadre = e.padre ? t("seo.descripcion.de_padre", { padre: e.padre }, locale) : "";
  const partes = [t("seo.descripcion.base", { nombre: e.nombre, nivel, de_padre: dePadre }, locale)];
  // Se añade cada dato mientras quepa, y la fuente al final si sobra sitio.
  for (const d of e.datos) {
    const frase = t(
      "seo.descripcion.dato",
      { indicador: d.indicador, valor: formatearValor(d.valor, d.unidad, locale), anyo: d.periodo },
      locale,
    );
    if ([...partes, frase].join(" ").length > DESCRIPCION_MAX) break;
    partes.push(frase);
  }
  if (e.fuente) {
    const frase = t("seo.descripcion.fuente", { fuente: e.fuente }, locale);
    if ([...partes, frase].join(" ").length <= DESCRIPCION_MAX) partes.push(frase);
  }
  return acotar(partes.join(" "), DESCRIPCION_MAX);
}

export function metadatosFicha(e: EntradaMetadatos): Metadata {
  const locale = e.locale ?? LOCALE_DEFECTO;
  const sitio = e.sitio === undefined ? urlSitio() : e.sitio;
  const locales = e.locales ?? LOCALES_SEO;
  const title = tituloFicha(e.nombre, e.nivel, locale);
  const description = descripcionFicha(e, locale);
  const url = e.urnCanonico ? urlFicha(e.urnCanonico, locale, sitio) : null;
  // Index solo si hay sitio con el que construir el canonical Y la política la deja entrar.
  // Y solo en los idiomas abiertos: el layout de `/en` dice `noindex`, pero esta metadata lo pisa.
  const indexar = Boolean(sitio && url && e.indexable && locales.includes(locale));
  // La imagen solo se anuncia donde la ruta la sirve (la política de indexado) y con URL
  // absoluta: sin `SITE_URL` o fuera de la política, tarjeta pequeña y sin imagen.
  const imagen = indexar && e.urnCanonico ? urlImagenOg(e.urnCanonico, locale, sitio) : null;

  const meta: Metadata = {
    title,
    description,
    robots: indexar ? { index: true, follow: true } : { index: false, follow: true },
    openGraph: {
      type: "website",
      title,
      description,
      siteName: t("seo.sitio", {}, locale),
      locale: OG_LOCALE[locale] ?? locale,
      ...(url ? { url } : {}),
      ...(imagen
        ? { images: [{ url: imagen, width: OG_ANCHO, height: OG_ALTO, alt: t("seo.og.alt", { nombre: e.nombre }, locale) }] }
        : {}),
    },
    twitter: imagen
      ? { card: "summary_large_image", title, description, images: [imagen] }
      : { card: "summary", title, description },
  };
  if (sitio) meta.metadataBase = new URL(sitio);
  if (url && e.urnCanonico) {
    const languages =
      locales.length > 1
        ? {
            ...Object.fromEntries(locales.map((l) => [l, urlFicha(e.urnCanonico as string, l, sitio) as string])),
            "x-default": urlFicha(e.urnCanonico as string, LOCALE_DEFECTO, sitio) as string,
          }
        : undefined;
    meta.alternates = { canonical: url, ...(languages ? { languages } : {}) };
  }
  return meta;
}
