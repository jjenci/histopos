// ─────────────────────────────────────────────────────────────────────────────
// La portada pública (`/inicio` y `/en/inicio`): qué es Histopos, para quien llega sin
// saberlo. Server Component prerenderizado SIN base de datos: las cifras son constantes
// (`lib/portada/cifras.ts`) y nada aquí consulta. El único JavaScript que viaja es el de la
// cabecera (la marca-menú, que ya está en el bundle común). Ver `docs/portada.md`.
//
// El idioma llega por parámetro (`locale`), como en las fichas del Explorador: en servidor no
// hay contexto de React y `t()` no tiene locale global (`docs/i18n.md`).
// ─────────────────────────────────────────────────────────────────────────────

import type { Metadata } from "next";
import { t, type Locale } from "@/lib/i18n";
import { CLASE_SALTO } from "@/components/ui/salto";
import { CIFRAS, formatearCifra } from "@/lib/portada/cifras";
import { CabeceraPortada } from "./CabeceraPortada";
import { Hero } from "./Hero";
import { Cifras } from "./Cifras";
import { ComoFunciona } from "./ComoFunciona";
import { Fuentes } from "./Fuentes";
import { PiePortada } from "./PiePortada";

export const ID_CONTENIDO_PORTADA = "contenido";

/**
 * Metadatos de la portada, puros: sin `urlSitio()` ni `connection()`, para que la página siga
 * siendo estática (el canonical de `/` se retiró por eso, `docs/seo.md`). Sin `og:image` ni
 * `og:url`: exigen URL absoluta; los `hreflang` de `/inicio` y `/en/inicio` los dice el sitemap.
 */
export function metadatosPortada(locale: Locale): Metadata {
  const title = t("portada.meta.titulo", {}, locale);
  const description = t(
    "portada.meta.descripcion",
    { indicadores: formatearCifra(CIFRAS.indicadores, locale), elecciones: formatearCifra(CIFRAS.elecciones, locale) },
    locale,
  );
  return {
    title,
    description,
    openGraph: {
      type: "website",
      title,
      description,
      siteName: t("seo.sitio", {}, locale),
      locale: locale === "en" ? "en_GB" : "es_ES",
    },
    twitter: { card: "summary", title, description },
  };
}

/** El `<main>` de la portada, sin cabecera ni pie: lo que se prueba sin React Query. */
export function CuerpoPortada({ locale }: { locale: Locale }) {
  return (
    <main id={ID_CONTENIDO_PORTADA} tabIndex={-1} className="flex-1 outline-none">
      <Hero locale={locale} />
      <Cifras locale={locale} />
      <ComoFunciona locale={locale} />
      <Fuentes locale={locale} />
    </main>
  );
}

export function Portada({ locale }: { locale: Locale }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a href={`#${ID_CONTENIDO_PORTADA}`} className={CLASE_SALTO}>
        {t("portada.salto", {}, locale)}
      </a>
      <CabeceraPortada />
      <CuerpoPortada locale={locale} />
      <PiePortada locale={locale} />
    </div>
  );
}

/** El contenedor de cada sección: el mismo ancho y los mismos márgenes laterales (16 px en móvil). */
export const CONTENEDOR = "mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8";
