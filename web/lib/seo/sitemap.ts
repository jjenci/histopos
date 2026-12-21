// ─────────────────────────────────────────────────────────────────────────────
// El sitemap: la portada y las fichas que la política deja indexar (`indexable.ts`).
//
// Hacen falta del orden de 12-20 mil URL, no las 680.000 entidades: casi todas son
// secciones, mesas y asentamientos. Cabe en un solo `sitemap.xml` (tope 50.000). Si algún
// día no cabe, `generateSitemaps` NO sirve (solo genera `/sitemap/[id].xml`, sin índice):
// hay que hacer a mano `app/sitemap.xml/route.ts` con un índice y rutas por tramos.
//
// No lleva `lastmod`: `geo.entidad.actualizado_en` solo cambia al renombrar o editar, no al
// cargar datos, y un lastmod falso lo ignora Google. Ver «migración recomendada» en
// `docs/seo.md` (una vista materializada con el último dato de cada entidad).
// ─────────────────────────────────────────────────────────────────────────────

import type { MetadataRoute } from "next";
import { RUTAS_LEGALES } from "@/lib/core/identidad";
import { sql } from "@/lib/db";
import {
  esquemasIndexables,
  esquemasQueExigenFrontera,
  esquemasQueExigenSerie,
} from "./indexable";
import { LOCALES_SEO, LOCALE_DEFECTO, pathFicha, prefijoLocale, urlSitio } from "./sitio";

/** Tope del protocolo por fichero. */
export const MAX_URLS_SITEMAP = 50_000;
/** Umbral a partir del cual hay que pasar a un índice de sitemaps hecho a mano. */
export const UMBRAL_INDICE = 45_000;
export const TTL_MEMO_MS = 60 * 60 * 1000;
/** Tras un refresco fallido no se vuelve a intentar antes de esto: la consulta es pesada. */
export const ESPERA_TRAS_FALLO_MS = 60 * 1000;

export interface EntidadIndexable {
  nombre: string;
  esquema: string;
  codigo: string;
}

/**
 * Las entidades de la política, con el código de mayor prioridad de cada una. Los tres
 * arrays salen de `indexable.ts`: la lista no se repite aquí.
 */
export async function consultarIndexables(): Promise<EntidadIndexable[]> {
  const esquemas = esquemasIndexables();
  const exigenSerie = esquemasQueExigenSerie();
  const exigenFrontera = esquemasQueExigenFrontera();
  return sql<EntidadIndexable[]>`
    SELECT DISTINCT ON (e.id) e.nombre, k.esquema, k.codigo
      FROM geo.entidad_codigo k
      JOIN geo.entidad e ON e.id = k.entidad_id
     WHERE k.esquema = ANY(${esquemas}::text[])
       AND e.tipo = 'territorio'
       AND (NOT (k.esquema = ANY(${exigenSerie}::text[]))
            OR EXISTS (SELECT 1 FROM indicadores.catalogo_entidad_serie s WHERE s.entidad_id = e.id))
       AND (NOT (k.esquema = ANY(${exigenFrontera}::text[]))
            OR EXISTS (SELECT 1 FROM geo.entidad_frontera f WHERE f.entidad_id = e.id))
     ORDER BY e.id, array_position(${esquemas}::text[], k.esquema)
  `.then((r) => [...r]);
}

declare global {
  var _seoSitemapMemo: { en: number; filas: EntidadIndexable[] } | undefined;
  var _seoSitemapEnVuelo: Promise<EntidadIndexable[]> | undefined;
  /** Cuándo (el `ahora` de la petición) falló el último refresco; `undefined` si el último fue bien. */
  var _seoSitemapFalloEn: number | undefined;
}

/**
 * La consulta, memoizada una hora en el proceso: un rastreador no debe poder pasarla en
 * bucle. Pasada la hora se sirve lo que hay y se refresca detrás (stale-while-revalidate),
 * porque en frío la consulta tarda decenas de segundos y no se le hace esperar a nadie dos
 * veces. Las peticiones simultáneas comparten una sola consulta, y si el refresco falla
 * se sigue sirviendo la copia anterior sin reintentar hasta pasados `ESPERA_TRAS_FALLO_MS`.
 */
export function indexablesMemo(
  ahora: number = Date.now(),
  consulta: () => Promise<EntidadIndexable[]> = consultarIndexables,
): Promise<EntidadIndexable[]> {
  const m = globalThis._seoSitemapMemo;
  if (m && ahora - m.en < TTL_MEMO_MS) return Promise.resolve(m.filas);
  const lanzar = () =>
    (globalThis._seoSitemapEnVuelo ??= consulta()
      .then((filas) => {
        globalThis._seoSitemapMemo = { en: ahora, filas };
        globalThis._seoSitemapFalloEn = undefined;
        return filas;
      })
      .finally(() => {
        globalThis._seoSitemapEnVuelo = undefined;
      }));
  if (!m) return lanzar();
  const fallo = globalThis._seoSitemapFalloEn;
  if (fallo !== undefined && ahora - fallo < ESPERA_TRAS_FALLO_MS) return Promise.resolve(m.filas);
  lanzar().catch((e) => {
    globalThis._seoSitemapFalloEn = ahora;
    console.error("[sitemap] no se pudo refrescar; se sigue sirviendo la copia anterior", e);
  });
  return Promise.resolve(m.filas);
}

/** `/` y las fichas, con URL absoluta. Sin sitio, nada: un `<urlset>` vacío. */
export function entradasSitemap(sitio: string | null, filas: readonly EntidadIndexable[]): MetadataRoute.Sitemap {
  if (!sitio) return [];
  // Cada URL con sus alternativas: es el único sitio donde la portada dice sus `hreflang`, porque se
  // prerenderiza en un build sin `SITE_URL`.
  const alternativas = (ruta: (locale: string) => string) => ({
    languages: {
      ...Object.fromEntries(LOCALES_SEO.map((l) => [l, `${sitio}${ruta(l)}`])),
      "x-default": `${sitio}${ruta(LOCALE_DEFECTO)}`,
    },
  });
  const portada = (l: string) => (prefijoLocale(l) || "/");
  const portadas = LOCALES_SEO.map((l) => ({ url: `${sitio}${portada(l)}`, alternates: alternativas(portada) }));
  // La portada pública `/inicio` (docs/portada.md): estática y sin canonical, como `/`.
  const inicio = (l: string) => `${prefijoLocale(l)}/inicio`;
  const inicios = LOCALES_SEO.map((l) => ({ url: `${sitio}${inicio(l)}`, alternates: alternativas(inicio) }));
  const fichas = filas.flatMap((f) => {
    const ruta = (l: string) => pathFicha(`entidad:${f.esquema}:${f.codigo}`, l);
    return LOCALES_SEO.map((l) => ({ url: `${sitio}${ruta(l)}`, alternates: alternativas(ruta) }));
  });
  // Las páginas legales: su texto está en español y es el mismo en los dos árboles, así que solo
  // se anuncia la versión en español (la de `/en` apunta a ella con su canónica).
  const legales = RUTAS_LEGALES.map((r) => ({ url: `${sitio}${r}` }));
  const todas = [...portadas, ...inicios, ...legales, ...fichas];
  if (todas.length > UMBRAL_INDICE) {
    console.warn(
      `[sitemap] ${todas.length} URL: cerca (o por encima) del tope de ${MAX_URLS_SITEMAP}. Hay que pasar a un índice de sitemaps (docs/seo.md).`,
    );
  }
  return todas.slice(0, MAX_URLS_SITEMAP);
}

export async function sitemapCompleto(): Promise<MetadataRoute.Sitemap> {
  const sitio = urlSitio();
  if (!sitio) {
    console.warn("[sitemap] SITE_URL no está definida: el sitemap sale vacío y las fichas salen noindex.");
    return [];
  }
  return entradasSitemap(sitio, await indexablesMemo());
}
