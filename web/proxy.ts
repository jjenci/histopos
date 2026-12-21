// ─────────────────────────────────────────────────────────────────────────────
// La puerta única: las rutas de los dominios apagados (404) y auth de escritura (y de
// `/api/admin` · `/api/ingesta` en lectura). La licencia NO se decide aquí (fase 4, D4): el corte
// de `/api/agentes/<urn>/datos?serie=` lo contesta su ruta, con `lib/datos/licencia.ts`, el único
// sitio que decide si un dato se sirve.
//
// Next 16 corre este fichero en Node (no en Edge como el `middleware.ts`
// deprecado), así que aquí sí se puede hablar con Postgres y usar `node:crypto`.
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server";
import { decidirAcceso } from "@/lib/core/acceso";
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
};

/** Los de este build: la variable se incrusta al compilar (el `ARG` del `Dockerfile`). */
const APAGADOS = dominiosApagados();

const REALES: Deps = {
  credencialValida,
  tokenConfigurado,
  produccion: () => process.env.NODE_ENV === "production",
};

const NO_STORE = { "Cache-Control": "no-store" } as const;

/** Separada y con `deps` inyectables para poder probarla sin BD ni servidor. */
export async function decidir(req: NextRequest, deps: Deps = REALES): Promise<NextResponse> {
  const { pathname } = req.nextUrl;

  // Lo primero: las rutas de la API de un dominio apagado no existen en este build (las declara su
  // manifiesto, `rutasApi`). Ni la credencial ni el método cambian eso.
  const apagado = dominioApagadoDeRuta(pathname, deps.dominiosApagados?.() ?? APAGADOS);
  if (apagado) {
    return NextResponse.json({ error: "dominio_apagado", dominio: apagado.id }, { status: 404, headers: NO_STORE });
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
    return res;
  }

  const decision = decidirAcceso({
    metodo: req.method,
    pathname,
    busqueda: req.nextUrl.search,
    autenticado: deps.credencialValida(req),
    tokenConfigurado: deps.tokenConfigurado(),
    produccion: deps.produccion(),
    origen: req.headers.get("origin"),
    host: req.headers.get("host"),
  });

  if (decision.tipo === "redirige") {
    return NextResponse.redirect(new URL(decision.destino, req.url));
  }
  if (decision.tipo === "corta") {
    return NextResponse.json(
      { error: decision.error, message: decision.message },
      { status: decision.status, headers: NO_STORE },
    );
  }

  return NextResponse.next();
}

export function proxy(req: NextRequest) {
  return decidir(req);
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
