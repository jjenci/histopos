// Se ejecuta una vez al arrancar el servidor (`register`).
//
// · Comprueba el entorno con `lib/core/arranque.ts`: en producción, un error de configuración
//   que dejaría la instancia mal en silencio (conectar sin el rol `app_web`, no tener token de
//   operador) impide arrancar; lo que solo degrada sale como aviso en el log. Entre los avisos,
//   que falta `SITE_URL`: olvidarla desindexa el sitio en silencio (fichas `noindex`,
//   `Disallow: /`, sitemap vacío). Ver `docs/seo.md`.
// · Lee los metadatos del dato (`lib/core/metaDato.ts`) por detrás, sin esperar: el primer
//   `?meta=js` ya los encuentra. Si la BD no contesta, lo reintentan las peticiones siguientes.
//
// Next compila este fichero también para el runtime Edge, donde `process.exit` no existe
// y el compilador avisa: la parte de Node va en `lib/arranqueNode.ts`, importada solo
// en el runtime de Node (el patrón que recomienda la documentación de Next).

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // En `next build` no hay entorno de producción que comprobar ni BD a la que preguntar.
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  await (await import("./lib/arranqueNode")).comprobarAlArrancar();
  // Import dinámico: `lib/db` no se puede cargar en el runtime edge.
  void import("@/lib/catalogo/metaDatoServidor")
    .then((m) => m.asegurarMetaDato())
    // Sin BD (o sin `DATABASE_URL`) el arranque sigue: los metadatos se leen en la primera petición.
    .catch(() => {});
}
