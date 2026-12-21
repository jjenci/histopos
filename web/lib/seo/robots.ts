// Las reglas de `robots.txt`, puras. Con `SITE_URL` se permite todo menos lo que no es
// contenido (administración, ingesta, acceso, API, el redirector y las vistas con filtros
// en la query) y se anuncia el sitemap; sin ella, `Disallow: /` y ni rastro de sitemap: es
// el fallo seguro (no se indexa por la IP ni por un túnel).

import type { MetadataRoute } from "next";

const SIN_INDEXAR_POR_IDIOMA = [
  "/admin",
  "/ingesta",
  "/acceso",
  "/explorador/ir",
  // La lista del explorador y las fichas con filtros (`?anyo=`) son la misma página con
  // otra vista: el canonical manda y no hay nada que rastrear.
  "/explorador?",
  "/explorador/*?",
];

export const RUTAS_NO_INDEXABLES: readonly string[] = [
  "/api",
  ...SIN_INDEXAR_POR_IDIOMA,
  ...SIN_INDEXAR_POR_IDIOMA.map((r) => `/en${r}`),
];

export function reglasRobots(sitio: string | null): MetadataRoute.Robots {
  if (!sitio) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: [...RUTAS_NO_INDEXABLES] }],
    sitemap: `${sitio}/sitemap.xml`,
  };
}
