// Traducción de los errores del explorador a HTTP, en un solo sitio para las
// cuatro rutas. Reutiliza `ok`/`error` de /api/ingesta, que ya ponen `no-store`.

import { conReintento, esErrorTransitorioBd } from "@/lib/errorBd";
import { esEsquemaPendiente, error, ok } from "@/lib/ingesta/respuesta";
import { FiltroRequeridoError, MetamodeloError } from "@/lib/ingesta/sqlBuilder";
import { ObjetoDesconocidoError } from "@/lib/ingesta/queries/meta";
import { AgenteNoEncontradoError, FacetaDesconocidaError, TipoDesconocidoError } from "./registro";
import { CursorInvalidoError } from "./cursor";

export { ok };

/**
 * La caché de una respuesta pública que no depende de quién la pide (ni cuota, ni licencia, ni
 * sesión): la de la ficha de una entidad en una fecha, como la de la ruta del histórico que
 * sustituyó (fase 6, H8). Los hechos no cambian; lo que la base sabe de ellos, solo al recargar.
 */
export const CACHE_PUBLICA = "public, max-age=3600, s-maxage=86400";

/**
 * La respuesta de una ruta del explorador: `no-store` salvo que `publica()`, preguntada tras
 * contestar bien, diga que la respuesta se puede cachear (`CACHE_PUBLICA`). Los errores, nunca.
 */
export async function responderAgentes<T>(fn: () => Promise<T>, publica?: () => boolean) {
  try {
    const r = ok(await fn());
    if (publica?.()) r.headers.set("Cache-Control", CACHE_PUBLICA);
    return r;
  } catch (e) {
    if (e instanceof TipoDesconocidoError || e instanceof ObjetoDesconocidoError)
      return error("tipo_desconocido", e.message, 404);
    if (e instanceof AgenteNoEncontradoError) return error("not_found", e.message, 404);
    if (e instanceof FacetaDesconocidaError) return error("faceta_desconocida", e.message, 404);
    if (e instanceof FiltroRequeridoError) return error("filtro_requerido", e.message, 422);
    if (e instanceof MetamodeloError || e instanceof CursorInvalidoError) return error("bad_request", e.message, 400);
    if (esEsquemaPendiente(e)) {
      return error(
        "esquema_pendiente",
        "Faltan migraciones de la BD (080+): el modelo único de entidades no está. Ejecuta `docker compose run --rm migrate up` en datamaps-ingest.",
        503,
      );
    }
    // 57014 = query_canceled: el `statement_timeout` de la web (`lib/db.ts`). Las listas
    // con búsqueda y los conteos de relaciones son las consultas más lentas de la web. Con
    // él, lo demás transitorio (sin conexión, sobrecarga: `lib/errorBd.ts`): 503 con
    // `Retry-After`, no un 500.
    if (esErrorTransitorioBd(e)) {
      console.error("[api/agentes] la BD no pudo contestar a tiempo", e);
      return conReintento(
        error("timeout", "La consulta tardó demasiado y se canceló: acótala más o inténtalo de nuevo", 503),
      );
    }
    // El detalle se queda en el log: el mensaje de un error inesperado es de Postgres o de
    // postgres.js (`invalid input syntax for type bigint: "NaN"`), y cuenta al cliente
    // cómo es la consulta por dentro sin servirle de nada.
    console.error("[api/agentes]", e);
    return error("server_error", "error inesperado", 500);
  }
}
