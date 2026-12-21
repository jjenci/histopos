// La única ruta exenta de la puerta (`RUTAS_EXENTAS` en `lib/core/acceso.ts`):
// sin ella no habría forma de entrar. Freno de fuerza bruta en memoria — se
// reinicia con el contenedor y no vale con dos instancias, pero con TLS + token
// largo el riesgo real es bajo.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  cookieDeSesion,
  credencialValida,
  igualEnTiempoConstante,
  ipDeCliente,
  IP_DESCONOCIDA,
  selloPorRenovar,
  tokenConfigurado,
  COOKIE,
} from "@/lib/acceso";
import { decidirAcceso, PAGINAS_PRIVADAS } from "@/lib/core/acceso";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;
const MAX_INTENTOS = 5;
const VENTANA_MS = 15 * 60 * 1000;
const ESPERA_MS = 250;

const intentos = new Map<string, { n: number; hasta: number }>();

/**
 * Además del límite por IP hay uno GLOBAL. La IP sale de `X-Forwarded-For`, que sin
 * un proxy delante la escribe el propio cliente: rotando la cabecera, el límite por
 * IP no limita nada (y cada valor nuevo era una entrada más en el mapa, sin tope).
 * Es una instancia de un solo operador, así que un tope al total de fallos es barato
 * y es el único que un atacante no puede esquivar.
 *
 * El global frena INTENTOS FALLIDOS, no al operador: con la clave buena no se mira. Antes
 * se comprobaba antes de leer la clave, y 50 claves falsas desde cualquier sitio dejaban
 * fuera durante 15 minutos a quien sí la sabía (un bloqueo de la cuenta a coste cero).
 * Que la clave buena lo salte no le da nada al atacante: para saltarlo hay que saberla.
 */
const CLAVE_GLOBAL = "\u0000global";
const MAX_INTENTOS_GLOBAL = 50;
const MAX_ENTRADAS = 5000;

function superado(clave: string, max: number): boolean {
  const e = intentos.get(clave);
  return !!e && e.n >= max && Date.now() < e.hasta;
}

function sumarFallo(clave: string, ahora: number): void {
  const e = intentos.get(clave);
  if (!e || ahora >= e.hasta) intentos.set(clave, { n: 1, hasta: ahora + VENTANA_MS });
  else e.n += 1;
}

function registrarFallo(clave: string): void {
  const ahora = Date.now();
  if (intentos.size >= MAX_ENTRADAS) {
    for (const [k, e] of intentos) if (ahora >= e.hasta) intentos.delete(k);
    // Si aun así no cabe, se vacía lo individual: el global sigue contando.
    if (intentos.size >= MAX_ENTRADAS) {
      const global = intentos.get(CLAVE_GLOBAL);
      intentos.clear();
      if (global) intentos.set(CLAVE_GLOBAL, global);
    }
  }
  sumarFallo(clave, ahora);
  sumarFallo(CLAVE_GLOBAL, ahora);
}

function limpiar(clave: string): void {
  intentos.delete(clave);
}

const Body = z.object({ clave: z.string().min(1) });

export async function POST(req: NextRequest) {
  const token = process.env.DATAMAPS_ADMIN_TOKEN;
  if (!tokenConfigurado() || !token) {
    return NextResponse.json(
      { error: "auth_no_configurada", message: "DATAMAPS_ADMIN_TOKEN no está puesta" },
      { status: 503, headers: NO_STORE },
    );
  }

  const clave = ipDeCliente(req);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_request", message: "JSON inválido" }, { status: 400, headers: NO_STORE });
  }
  const parsed = Body.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "bad_request", message: "falta la clave" }, { status: 400, headers: NO_STORE });
  }

  // De aquí a `registrarFallo` no hay ningún `await`: comprobar el límite y apuntar el
  // intento son un solo paso para el event loop. Antes la espera iba en medio y N
  // peticiones simultáneas pasaban todas la comprobación antes de que se apuntara la
  // primera: el límite de 5 dejaba probar tantas claves como cupieran en 250 ms.
  const correcta = igualEnTiempoConstante(parsed.data.clave, token);
  // Sin cabecera de proxy todos caen en el mismo cubo (`IP_DESCONOCIDA`): bloquearlo con
  // la clave buena sería dejar fuera al operador por los fallos de cualquiera, que es el
  // mismo bloqueo a coste cero que el del global. Ahí la clave buena pasa; los fallos se
  // siguen frenando (el cubo y el global cuentan igual).
  const ipBloqueada = superado(clave, MAX_INTENTOS) && !(correcta && clave === IP_DESCONOCIDA);
  const bloqueada = ipBloqueada || (!correcta && superado(CLAVE_GLOBAL, MAX_INTENTOS_GLOBAL));
  if (!bloqueada) {
    // El cubo compartido no se vacía al entrar: lo vaciaría para quien esté probando
    // claves en él, con cinco intentos más cada vez que el operador entra.
    if (correcta) {
      if (clave !== IP_DESCONOCIDA) limpiar(clave);
    } else registrarFallo(clave);
  }

  // La espera va DESPUÉS de decidir y vale para todas las respuestas: frena la fuerza
  // bruta igual que antes y el tiempo de respuesta no dice si se estaba bloqueado.
  await new Promise((r) => setTimeout(r, ESPERA_MS));

  if (bloqueada) {
    return NextResponse.json(
      { error: "demasiados_intentos", message: "Demasiados intentos: prueba de nuevo más tarde" },
      { status: 429, headers: NO_STORE },
    );
  }
  if (!correcta) {
    return NextResponse.json({ error: "clave_invalida", message: "Clave incorrecta" }, { status: 401, headers: NO_STORE });
  }

  const res = NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE });
  res.cookies.set(cookieDeSesion(token));
  return res;
}

/**
 * Salir borra la cookie de ESTE navegador; no revoca el sello (una copia seguiría valiendo
 * hasta caducar). Revocar de verdad todas las sesiones es subir `DATAMAPS_SESION_GENERACION`
 * y relanzar el contenedor (`lib/acceso.ts`).
 */
export async function DELETE() {
  const res = NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE });
  res.cookies.set({ name: COOKIE, value: "", path: "/", maxAge: 0 });
  return res;
}

/**
 * El estado de la sesión para la interfaz (`AppNav`): la cookie es `httpOnly` y el cliente
 * no la puede leer. `paginasPrivadas` dice si `/admin` y `/ingesta` abrirían ahora, con la
 * MISMA decisión que tomará `proxy.ts` (en desarrollo sin token abren sin sesión). Solo
 * informa: quien guarda la puerta sigue siendo el proxy.
 *
 * De paso cambia un sello v1 (aceptado aún con la generación "0") por uno v2: `AppNav` lo
 * pide al cargar cada página, así que las sesiones abiertas antes del v2 pasan solas.
 */
export async function GET(req: NextRequest) {
  const autenticado = credencialValida(req);
  const paginasPrivadas =
    decidirAcceso({
      metodo: "GET",
      pathname: PAGINAS_PRIVADAS[0],
      autenticado,
      tokenConfigurado: tokenConfigurado(),
      produccion: process.env.NODE_ENV === "production",
      origen: null,
      host: null,
    }).tipo === "pasa";
  const res = NextResponse.json({ autenticado, paginasPrivadas }, { status: 200, headers: NO_STORE });
  const token = process.env.DATAMAPS_ADMIN_TOKEN;
  if (token && selloPorRenovar(req)) res.cookies.set(cookieDeSesion(token));
  return res;
}
