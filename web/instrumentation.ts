// Se ejecuta una vez al arrancar el servidor.
//
// · Avisa si falta `SITE_URL` en producción: olvidarla desindexa el sitio en silencio (fichas
//   `noindex`, `Disallow: /`, sitemap vacío), así que el arranque lo dice en el log. Ver
//   `docs/seo.md`.
// · Lee los metadatos del dato (`lib/core/metaDato.ts`) por detrás, sin esperar: el primer
//   `?meta=js` ya los encuentra. Si la BD no contesta, lo reintentan las peticiones siguientes.

import { urlSitio } from "@/lib/seo/sitio";

export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // En `next build` no hay BD a la que preguntar.
  if (process.env.NEXT_PHASE !== "phase-production-build") {
    // Import dinámico: `lib/db` no se puede cargar en el runtime edge.
    void import("@/lib/catalogo/metaDatoServidor")
      .then((m) => m.asegurarMetaDato())
      // Sin BD (o sin `DATABASE_URL`) el arranque sigue: los metadatos se leen en la primera petición.
      .catch(() => {});
  }
  if (process.env.NODE_ENV === "production" && !urlSitio()) {
    console.warn(
      "[seo] SITE_URL no está definida (o no es una URL http/https): las fichas salen noindex, robots.txt pide «Disallow: /» y el sitemap va vacío.",
    );
  }
}
