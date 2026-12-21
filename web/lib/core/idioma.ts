// ─────────────────────────────────────────────────────────────────────────────
// Qué idioma ver al entrar por una URL sin prefijo. Núcleo puro, como `acceso.ts`: lo usa
// `web/proxy.ts` y se prueba sin servidor.
//
// En orden: la cookie del selector de idioma, que siempre gana; luego `Accept-Language`,
// negociado solo entre español e inglés. Sin ninguna de las dos, español: los buscadores no
// mandan esa cabecera, así que indexan `/` en español y llegan a `/en` por `hreflang`.
//
// Solo redirige de `/x` a `/en/x`, nunca al revés: un enlace a `/en/…` que alguien comparte se
// abre en inglés para quien sea, y la cookie decide solo lo que no dice la URL.
// ─────────────────────────────────────────────────────────────────────────────

import { localeDeRuta, rutaLocal, type Locale } from "@/lib/i18n/rutas";

/** La cookie que fija el selector de idioma. */
export const COOKIE_IDIOMA = "dm-idioma";

/** El idioma preferido entre los dos de la web según `Accept-Language`; `null` si no nombra ninguno. */
export function idiomaDeAcceptLanguage(cabecera: string | null | undefined): Locale | null {
  if (!cabecera) return null;
  let mejor: { locale: Locale; q: number } | null = null;
  for (const trozo of cabecera.split(",")) {
    const [etiqueta, ...params] = trozo.trim().toLowerCase().split(";");
    const base = etiqueta.trim().split("-")[0];
    if (base !== "es" && base !== "en") continue;
    const parametro = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
    const q = parametro ? Number(parametro.slice(2)) : 1;
    if (!Number.isFinite(q) || q <= 0) continue;
    // Con la misma `q`, gana la que viene antes: es el orden que eligió el navegador.
    if (!mejor || q > mejor.q) mejor = { locale: base, q };
  }
  return mejor?.locale ?? null;
}

export type PeticionIdioma = {
  metodo: string;
  pathname: string;
  /** La query con su `?`: el enlace compartido tiene que seguir enseñando lo mismo. */
  busqueda?: string;
  cookie: string | null | undefined;
  acceptLanguage: string | null | undefined;
  /** `Sec-Fetch-Dest`. Lo que no es un documento (`empty`, `image`…) no se redirige. */
  secFetchDest: string | null | undefined;
  /** Cabeceras `RSC` o `Next-Router-Prefetch`: navegación interna de Next, dentro de un mismo árbol. */
  navegacionInterna: boolean;
};

const FICHERO = /\.[a-z0-9]+$/i;

/** La URL a la que redirigir, o `null` si la petición se queda donde está. */
export function redireccionDeIdioma(p: PeticionIdioma): string | null {
  if (p.metodo !== "GET" || p.navegacionInterna) return null;
  if (p.secFetchDest && p.secFetchDest !== "document") return null;
  if (localeDeRuta(p.pathname) !== "es") return null;
  if (p.pathname === "/api" || p.pathname.startsWith("/api/") || p.pathname.startsWith("/_next/")) return null;
  // robots.txt, sitemap.xml, icon.svg, …/og.png: no son páginas.
  if (FICHERO.test(p.pathname)) return null;

  const elegido = p.cookie === "es" || p.cookie === "en" ? p.cookie : idiomaDeAcceptLanguage(p.acceptLanguage);
  if (elegido !== "en") return null;
  return `${rutaLocal(p.pathname, "en")}${p.busqueda ?? ""}`;
}
