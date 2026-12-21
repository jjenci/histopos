import { localeDelDocumento, t } from "@/lib/i18n";

/**
 * El error de una respuesta no 2xx. Su mensaje puede acabar en pantalla (un `alert` de error,
 * un aviso), así que sale del diccionario, en el idioma de la página: siempre se lanza dentro de
 * una `queryFn` o de una mutación, fuera del render.
 */
export function textoErrorHttp(status: number, url?: string): string {
  const locale = localeDelDocumento();
  return url === undefined
    ? t("datos.http.estado", { status }, locale)
    : t("datos.http.estadoEn", { status, url }, locale);
}

export function errorHttp(status: number, url?: string): Error & { status: number } {
  return Object.assign(new Error(textoErrorHttp(status, url)), { status });
}

/** Intentos de más, como mucho, de una petición que ha fallado por algo pasajero. */
export const REINTENTOS_TRANSITORIOS = 3;

/**
 * ¿Se reintenta una petición que ha fallado? Solo si es pasajero —un 5xx (la BD ocupada o fuera de
 * tiempo: 503 con Retry-After, `lib/errorBd.ts`) o la red (sin estado)— y como mucho
 * `REINTENTOS_TRANSITORIOS` veces. Un 4xx (no existe, mal pedido) es una respuesta: no se repite. Para
 * el `retry` de React Query (`intentos`: los fallos que lleva).
 */
export function reintentarSiTransitorio(intentos: number, error: unknown): boolean {
  if (intentos >= REINTENTOS_TRANSITORIOS) return false;
  return !esRespuestaDefinitiva(error);
}

/**
 * ¿El error es una RESPUESTA del servidor (un 4xx: no existe, mal pedido), y no algo pasajero (un 5xx,
 * la red)? Solo entonces se puede decir «no existe» o «no hay»; lo demás es «no se ha podido saber».
 */
export function esRespuestaDefinitiva(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === "number" && status < 500;
}
