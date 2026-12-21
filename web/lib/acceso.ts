// Configuración de SERVIDOR de la credencial de escritura: la única lectura de
// `DATAMAPS_ADMIN_TOKEN`. Sin `lib/db`: lo importa `web/proxy.ts`, que corre
// antes de cualquier consulta a la base de datos.
//
// La cookie NO lleva el secreto (es un sello HMAC), así que robarla del disco o
// de un log no da un `Bearer` válido: hace falta el token para reproducir el sello.
//
// Sello v2 (fase 7, A6): `v2.<iat>.<mac>`, con `iat` el momento de entrar en segundos
// y `mac = HMAC-SHA256(token, "dm_sesion_v2\n<generación>\n<iat>")`. El servidor
// comprueba la caducidad (`MAX_EDAD`, la misma que el `maxAge` del navegador) y la
// generación (`DATAMAPS_SESION_GENERACION`, "0" por defecto): subirla y relanzar el
// contenedor revoca todas las sesiones sin cambiar el token. El logout solo borra la
// cookie del navegador; una copia de la cookie sigue valiendo hasta que caduca o se
// sube la generación.
//
// Transición: el sello v1 (`HMAC(token, "dm_sesion_v1")`, fijo y sin caducidad) se
// acepta todavía con la generación "0", y `GET /api/acceso` (el que hace `AppNav` en
// cada página) lo cambia por uno v2. Con otra generación, el v1 ya no vale.

import { createHmac, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { NextRequest } from "next/server";

export const COOKIE = "dm_sesion";

/** La vida de una sesión, en segundos: la del navegador (`maxAge`) y la del servidor. */
export const MAX_EDAD = 60 * 60 * 24 * 30;
/** Holgura para relojes desfasados: un `iat` más adelantado que esto se rechaza. */
export const MAX_FUTURO = 5 * 60;

/** `iat` decimal sin signo ni ceros a la izquierda; `mac` en hexadecimal (SHA-256). */
const FORMATO_V2 = /^v2\.([1-9][0-9]{0,14})\.([0-9a-f]{64})$/;

export function tokenConfigurado(): boolean {
  return !!process.env.DATAMAPS_ADMIN_TOKEN;
}

/** `DATAMAPS_SESION_GENERACION`, o "0" si no está (o está vacía). */
export function generacionDeSesion(): string {
  return process.env.DATAMAPS_SESION_GENERACION?.trim() || "0";
}

function ahoraEnSegundos(): number {
  return Math.floor(Date.now() / 1000);
}

function macV2(token: string, generacion: string, iat: number): string {
  return createHmac("sha256", token).update(`dm_sesion_v2\n${generacion}\n${iat}`).digest("hex");
}

/** El sello v1, fijo: solo para aceptarlo durante la transición (generación "0"). */
function selloV1(token: string): string {
  return createHmac("sha256", token).update("dm_sesion_v1").digest("hex");
}

/** El sello v2 de una sesión abierta en `iat` (segundos; por defecto, ahora). */
export function sello(token: string, iat: number = ahoraEnSegundos()): string {
  return `v2.${iat}.${macV2(token, generacionDeSesion(), iat)}`;
}

export function igualEnTiempoConstante(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) {
    // Compara igualmente (contra un buffer del mismo tamaño que `a`) para no
    // filtrar la longitud por temporización.
    timingSafeEqual(ba, ba);
    return false;
  }
  return timingSafeEqual(ba, bb);
}

/**
 * Qué sello lleva la cookie: `"v2"` si es un v2 vigente, `"v1"` si es el sello viejo y
 * todavía se acepta (generación "0"), `null` si no vale.
 */
export function selloDeCookie(
  valor: string | undefined,
  token: string,
  ahora: number = ahoraEnSegundos(),
): "v2" | "v1" | null {
  if (!valor) return null;
  const generacion = generacionDeSesion();
  const m = FORMATO_V2.exec(valor);
  if (m) {
    const iat = Number(m[1]);
    if (!Number.isSafeInteger(iat)) return null;
    if (iat - ahora > MAX_FUTURO) return null;
    if (ahora - iat >= MAX_EDAD) return null;
    return igualEnTiempoConstante(m[2], macV2(token, generacion, iat)) ? "v2" : null;
  }
  if (generacion === "0" && igualEnTiempoConstante(valor, selloV1(token))) return "v1";
  return null;
}

export function credencialValida(req: NextRequest): boolean {
  const token = process.env.DATAMAPS_ADMIN_TOKEN;
  if (!token) return false;

  const auth = req.headers.get("authorization");
  if (auth && auth.startsWith("Bearer ") && igualEnTiempoConstante(auth.slice(7), token)) {
    return true;
  }

  return selloDeCookie(req.cookies.get(COOKIE)?.value, token) !== null;
}

/**
 * ¿Trae la petición un sello v1 aún aceptado? Entonces quien contesta (`GET /api/acceso`)
 * lo cambia por uno v2 con `cookieDeSesion`.
 */
export function selloPorRenovar(req: NextRequest): boolean {
  const token = process.env.DATAMAPS_ADMIN_TOKEN;
  if (!token) return false;
  return selloDeCookie(req.cookies.get(COOKIE)?.value, token) === "v1";
}

export function cookieDeSesion(token: string) {
  return {
    name: COOKIE,
    value: sello(token),
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_EDAD,
  };
}

/** Valor de `DATAMAPS_PROXY` con el que se confía en `CF-Connecting-IP`. */
export const PROXY_CLOUDFLARE = "cloudflare";

/**
 * La IP del cliente.
 *
 * Detrás del túnel de Cloudflare (`DATAMAPS_PROXY=cloudflare`), la que Cloudflare pone en
 * `CF-Connecting-IP`: la cabecera la escribe su borde y el contenedor solo escucha en
 * loopback, así que nadie más puede ponerla. Sin esa confianza declarada se ignora (un
 * cliente directo la podría inventar) y vale el ÚLTIMO salto de `X-Forwarded-For`: el que
 * añade el proxy que tenemos delante, el único en el que se puede confiar. El primero lo
 * escribe quien quiera (`X-Forwarded-For: 1.2.3.4` desde el navegador del atacante), así que
 * con él cada intento podía estrenar IP y no llegar nunca al límite por IP. Sin proxy delante
 * el último también es del cliente; para eso está el límite global.
 */
export function ipDeCliente(req: Pick<Request, "headers">, proxy: string | undefined = process.env.DATAMAPS_PROXY): string {
  if (proxy === PROXY_CLOUDFLARE) {
    const cf = req.headers.get("cf-connecting-ip")?.trim();
    if (cf && isIP(cf)) return cf;
  }
  const saltos = (req.headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return saltos.at(-1) ?? req.headers.get("x-real-ip")?.trim() ?? IP_DESCONOCIDA;
}

/**
 * La «IP» de quien no trae ninguna cabecera de proxy. Sin proxy delante (el contenedor de
 * producción del PC en :3010) es la de TODOS: un solo cubo compartido por el operador y
 * cualquier otro.
 */
export const IP_DESCONOCIDA = "desconocida";
