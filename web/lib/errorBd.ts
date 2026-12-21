// ─────────────────────────────────────────────────────────────────────────────
// Cuándo un error de la BD es «ahora no puedo» y no «la consulta está mal», y cómo se contesta.
//
// Con la máquina cargada, una consulta de la web agota su `statement_timeout` (`lib/db.ts`, 57014)
// o no consigue conexión, y la ruta lanzaba: Next lo servía como un 500 genérico, igual que un
// fallo de programación. Lo transitorio es un 503 con `Retry-After` y sin caché: quien pide sabe
// que puede volver a intentarlo, y nada intermedio se guarda la respuesta. Nunca una parte del
// resultado: quien recibe un 503 no recibe filas. Un resultado imposible (`ResultadoRotoBd`) cuenta
// como transitorio: es de la BD o de su controlador, no de la consulta.
// ─────────────────────────────────────────────────────────────────────────────

/** Segundos que se piden al cliente antes de reintentar. */
export const REINTENTAR_TRAS_S = 5;

/**
 * SQLSTATE transitorios, uno a uno: cancelada por tiempo (57014), servidor parándose o arrancando
 * (57P01–03), sin recursos que se liberan solos (53000, memoria 53200, conexiones 53300), conexión
 * rota o perdida (08000, 08001, 08003, 08006, 08007), conflicto de concurrencia (40001, 40P01) y
 * cerrojo no disponible (55P03). No lo son, aunque compartan clase, la violación de protocolo
 * (08P01: parámetros mal casados, un fallo de programación), la conexión rechazada por el servidor
 * (08004), el disco lleno (53100) ni un límite de configuración (53400): reintentar no los arregla.
 */
const SQLSTATE_TRANSITORIO = new Set([
  "57014", "57P01", "57P02", "57P03",
  "53000", "53200", "53300",
  "08000", "08001", "08003", "08006", "08007",
  "40001", "40P01", "55P03",
]);

/** Los de postgres.js y de Node cuando no hay conexión con la BD. */
const CONEXION = new Set([
  "CONNECTION_CLOSED",
  "CONNECTION_ENDED",
  "CONNECTION_DESTROYED",
  "CONNECT_TIMEOUT",
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "EPIPE",
  "EAI_AGAIN",
  "ENOTFOUND",
]);

/** El `code` de `ResultadoRotoBd`. */
export const RESULTADO_ROTO = "RESULTADO_ROTO";

/**
 * Un resultado que la BD no puede haber dado: sin la fila de una consulta que siempre da una, o con
 * huecos delante. Es lo que dejaba postgres.js 3.4.9 tras una consulta que fallaba a mitad de sus
 * filas (un `statement_timeout` mientras llega un resultado grande): la siguiente de esa conexión
 * llegaba con sus filas desplazadas, `[r]` era `undefined` y la ruta caía en un `TypeError` (500).
 * Lo corrige el parche de `patches/`; esto queda para que un resultado así, venga de donde venga,
 * sea un 503 de «ahora no» y nunca un 200 con `null` ni un 500.
 */
export class ResultadoRotoBd extends Error {
  readonly code = RESULTADO_ROTO;
  constructor(que: string) {
    super(`resultado roto de la BD: ${que}`);
    this.name = "ResultadoRotoBd";
  }
}

/** `filas`, si llegan enteras; con huecos delante, `ResultadoRotoBd`. */
export function filasEnteras<T>(filas: T[], que: string): T[] {
  if (filas.length > 0 && !(0 in filas)) throw new ResultadoRotoBd(que);
  return filas;
}

/** La fila de una consulta que siempre da exactamente una (un `SELECT` sin `FROM`, sobre una fila). */
export function filaUnica<T>(filas: readonly T[], que: string): T {
  if (filas.length !== 1 || !(0 in filas)) throw new ResultadoRotoBd(que);
  return filas[0];
}

/**
 * ¿Es un error de la BD que se puede reintentar (tiempo agotado, sin conexión, sobrecarga, un
 * resultado roto)?
 */
export function esErrorTransitorioBd(e: unknown): boolean {
  const code = typeof e === "object" && e !== null ? (e as { code?: unknown }).code : undefined;
  return (
    typeof code === "string" && (SQLSTATE_TRANSITORIO.has(code) || CONEXION.has(code) || code === RESULTADO_ROTO)
  );
}

/**
 * `GET` (o el método que sea) que contesta `respuestaNoDisponible(error)` cuando lo que lanza es
 * transitorio de la BD, esté donde esté la lectura que falla; lo demás sigue lanzando (un 500).
 */
export function conBdNoDisponible<A extends unknown[]>(
  error: string,
  ruta: (...a: A) => Promise<Response>,
): (...a: A) => Promise<Response> {
  return async (...a) => {
    try {
      return await ruta(...a);
    } catch (e) {
      if (esErrorTransitorioBd(e)) return respuestaNoDisponible(error);
      throw e;
    }
  };
}

/**
 * El mismo 503 de «ahora no» para las rutas que ya tienen su forma de error (`{ error, message }` de
 * `/api/ingesta` y del explorador de agentes): su respuesta, sin caché y con `Retry-After`.
 */
export function conReintento<R extends Response>(res: R): R {
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("Retry-After", String(REINTENTAR_TRAS_S));
  return res;
}

/**
 * El 503 de «ahora no»: sin caché y sin datos y, si reintentar sirve de algo, con `Retry-After`. Sin
 * él, cuando lo que falla es la configuración de la BD y no su carga.
 */
export function respuestaNoDisponible(error: string, reintentar = true): Response {
  return Response.json(
    { error },
    {
      status: 503,
      headers: { "Cache-Control": "no-store", ...(reintentar ? { "Retry-After": String(REINTENTAR_TRAS_S) } : {}) },
    },
  );
}
