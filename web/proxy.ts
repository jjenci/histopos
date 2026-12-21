// ─────────────────────────────────────────────────────────────────────────────
// La puerta única: las rutas de los dominios apagados (404), auth de escritura (y de
// `/api/admin` · `/api/ingesta` en lectura) y las cabeceras de seguridad de toda respuesta
// (`lib/core/cabeceras.ts`). La licencia NO se decide aquí (fase 4, D4): el corte de
// `/api/agentes/<urn>/datos?serie=` lo contesta su ruta, con `lib/datos/licencia.ts`, el único
// sitio que decide si un dato se sirve.
//
// Next 16 corre este fichero en Node (no en Edge como el `middleware.ts`
// deprecado), así que aquí sí se puede hablar con Postgres y usar `node:crypto`.
//
// La CSP va sin nonce: las páginas se prerenderizan (`app/raiz.tsx`) y un nonce por petición
// obligaría a renderizarlas todas en cada visita. Ver la cabecera de `lib/core/cabeceras.ts`.
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server";
import { decidirAcceso } from "@/lib/core/acceso";
import { cabecerasSeguridad, llevaCsp, modoCspDe, politicaCsp, type ModoCsp } from "@/lib/core/cabeceras";
import { COOKIE_IDIOMA, redireccionDeIdioma } from "@/lib/core/idioma";
import { credencialValida, tokenConfigurado } from "@/lib/acceso";
import { dominioApagadoDeRuta, dominiosApagados } from "@/lib/dominios/encendidos";
import type { IdDominio } from "@/lib/dominios/tipos";

export type Deps = {
  credencialValida(req: NextRequest): boolean;
  tokenConfigurado(): boolean;
  produccion(): boolean;
  /** Los dominios apagados (`NEXT_PUBLIC_DOMINIOS_APAGADOS`); sin él, los de este build. */
  dominiosApagados?(): ReadonlySet<IdDominio>;
  /** `DATAMAPS_CSP`: `aplicar` (defecto), `informe` (solo `Report-Only`) u `off`. Sin él, el del entorno. */
  csp?(): ModoCsp;
  /** ¿Se sirve por HTTPS? Decide si va `Strict-Transport-Security`. Sin él, `esHttps`. */
  https?(req: NextRequest): boolean;
};

/**
 * HTTPS si el proxy de delante lo dice (`X-Forwarded-Proto: https`, que pone Cloudflare y
 * cualquier reverse proxy) o si `SITE_URL` es `https://`. Lo segundo hace falta: el propio
 * servidor de Next rellena `X-Forwarded-Proto: http` cuando nadie la trae, así que la
 * cabecera sola no distingue «sin proxy» de «proxy por HTTP». Un HSTS de más en un host
 * de pruebas por HTTP no hace nada: el navegador solo lo guarda si llega por HTTPS.
 */
export function esHttps(req: Pick<NextRequest, "headers">, siteUrl = process.env.SITE_URL): boolean {
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (proto === "https") return true;
  return (siteUrl ?? "").trim().toLowerCase().startsWith("https://");
}

/** Los de este build: la variable se incrusta al compilar (el `ARG` del `Dockerfile`). */
const APAGADOS = dominiosApagados();

const REALES: Deps = {
  credencialValida,
  tokenConfigurado,
  produccion: () => process.env.NODE_ENV === "production",
  csp: () => modoCspDe(process.env.DATAMAPS_CSP),
  https: (req) => esHttps(req),
};

const NO_STORE = { "Cache-Control": "no-store" } as const;

function aplicar(res: NextResponse, cabeceras: Record<string, string>): NextResponse {
  for (const [k, v] of Object.entries(cabeceras)) res.headers.set(k, v);
  return res;
}

/** Separada y con `deps` inyectables para poder probarla sin BD ni servidor. */
export async function decidir(req: NextRequest, deps: Deps = REALES): Promise<NextResponse> {
  const { pathname } = req.nextUrl;

  // Las cabeceras de seguridad van en TODA respuesta, también en las que corta la puerta.
  const produccion = deps.produccion();
  const modoCsp = (deps.csp ?? REALES.csp!)();
  const https = (deps.https ?? REALES.https!)(req);
  const csp = llevaCsp(pathname) && modoCsp !== "off" ? politicaCsp({ desarrollo: !produccion, https }) : null;
  const cabeceras = cabecerasSeguridad({ csp, modo: modoCsp, produccion, https });

  // Lo primero: las rutas de la API de un dominio apagado no existen en este build (las declara su
  // manifiesto, `rutasApi`). Ni la credencial ni el método cambian eso.
  const apagado = dominioApagadoDeRuta(pathname, deps.dominiosApagados?.() ?? APAGADOS);
  if (apagado) {
    return aplicar(
      NextResponse.json({ error: "dominio_apagado", dominio: apagado.id }, { status: 404, headers: NO_STORE }),
      cabeceras,
    );
  }

  // Antes de la puerta: de `/admin` se va a `/en/admin`, y ahí decide ella.
  const idioma = redireccionDeIdioma({
    metodo: req.method,
    pathname,
    busqueda: req.nextUrl.search,
    cookie: req.cookies.get(COOKIE_IDIOMA)?.value,
    acceptLanguage: req.headers.get("accept-language"),
    secFetchDest: req.headers.get("sec-fetch-dest"),
    navegacionInterna: req.headers.has("rsc") || req.headers.has("next-router-prefetch"),
  });
  if (idioma) {
    const res = NextResponse.redirect(new URL(idioma, req.url), 307);
    // La misma URL responde distinto según estas dos: que ninguna caché mezcle a nadie.
    res.headers.set("Vary", "Accept-Language, Cookie");
    res.headers.set("Cache-Control", "no-store");
    return aplicar(res, cabeceras);
  }

  const decision = decidirAcceso({
    metodo: req.method,
    pathname,
    busqueda: req.nextUrl.search,
    autenticado: deps.credencialValida(req),
    tokenConfigurado: deps.tokenConfigurado(),
    produccion,
    origen: req.headers.get("origin"),
    host: req.headers.get("host"),
  });

  if (decision.tipo === "redirige") {
    return aplicar(NextResponse.redirect(new URL(decision.destino, req.url)), cabeceras);
  }
  if (decision.tipo === "corta") {
    return aplicar(
      NextResponse.json(
        { error: decision.error, message: decision.message },
        { status: decision.status, headers: NO_STORE },
      ),
      cabeceras,
    );
  }

  return aplicar(NextResponse.next(), cabeceras);
}

export function proxy(req: NextRequest) {
  return decidir(req);
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
