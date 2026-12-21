import { createHash } from "node:crypto";
import { gzip } from "node:zlib";
import { promisify } from "node:util";

const gzipAsync = promisify(gzip);

// Por debajo de esto comprimir cuesta más de lo que ahorra.
const UMBRAL_BYTES = 1024;

/**
 * ETag DÉBIL del cuerpo: un resumen del JSON sin comprimir. Débil porque la misma
 * respuesta viaja en claro o en gzip según quién la pida, y las dos son la misma
 * representación a efectos de caché (RFC 9110 §8.8.1).
 */
export function etagDebil(cuerpo: string): string {
  return `W/"${createHash("sha1").update(cuerpo).digest("base64url")}"`;
}

/**
 * ¿`If-None-Match` casa con la ETag? Comparación débil (sin `W/`), lista separada por
 * comas y `*`, como manda RFC 9110 §13.1.2.
 */
export function casaIfNoneMatch(ifNoneMatch: string | null, etag: string): boolean {
  if (!ifNoneMatch) return false;
  if (ifNoneMatch.trim() === "*") return true;
  const opaca = (t: string) => t.trim().replace(/^W\//, "");
  const propia = opaca(etag);
  return ifNoneMatch.split(",").some((t) => opaca(t) === propia);
}

/**
 * Respuesta JSON comprimida con gzip si el cliente lo acepta, con ETag débil y 304.
 *
 * Next comprime las páginas pero NO las respuestas de los Route Handlers (`/api/*`), y
 * delante de la app no hay proxy que lo haga: las geometrías y los resultados viajaban en
 * crudo (39 MB las secciones de toda España). `zlib.gzip` es asíncrono —corre en el pool
 * de libuv, no bloquea el event loop— y el nivel 5 da casi toda la ganancia del 9 a una
 * fracción de la CPU.
 *
 * Tampoco ponen ETag: cuando el `max-age` vence, el navegador volvía a bajarse entero el
 * catálogo de indicadores (2 MB) o la jerarquía aunque no hubieran cambiado. Con la ETag
 * revalida, y si `If-None-Match` casa se contesta 304 sin cuerpo y sin comprimir nada.
 * La consulta a la BD se hace igual (la ETag sale del cuerpo); lo que se ahorra es la
 * compresión, la red y el `JSON.parse` del cliente.
 *
 * `cuerpo` va ya serializado: quien lo tenga como texto (las geometrías salen así de
 * Postgres) no paga un `JSON.parse`/`stringify` de ida y vuelta. `tipo` cambia el
 * `Content-Type` para lo que no es JSON y se sirve igual (el script de arranque de
 * `/api/indicadores?meta=js`).
 */
export async function respuestaJson(
  req: Request,
  cuerpo: string,
  headers: Record<string, string> = {},
  tipo = "application/json",
): Promise<Response> {
  const etag = etagDebil(cuerpo);
  // Lo que acompaña también al 304: caché y validación, sin cuerpo ni tipo de contenido.
  const validacion = { Vary: "Accept-Encoding", ...headers, ETag: etag };
  if (casaIfNoneMatch(req.headers.get("if-none-match"), etag)) {
    return new Response(null, { status: 304, headers: validacion });
  }
  const base = { "Content-Type": tipo, ...validacion };
  const aceptaGzip = /\bgzip\b/.test(req.headers.get("accept-encoding") ?? "");
  if (!aceptaGzip || cuerpo.length < UMBRAL_BYTES) {
    return new Response(cuerpo, { headers: base });
  }
  const comprimido = await gzipAsync(cuerpo, { level: 5 });
  return new Response(new Uint8Array(comprimido), {
    headers: { ...base, "Content-Encoding": "gzip" },
  });
}
