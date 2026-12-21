// ─────────────────────────────────────────────────────────────────────────────
// La puerta única: quién puede escribir y quién puede leer `/api/admin/**` y
// `/api/ingesta/**`. Núcleo puro (sin `next`, sin `lib/db`, sin React) para que
// `web/proxy.ts` lo pueda probar sin servidor ni base de datos.
//
// La regla, en una frase: todo lo público sigue igual byte a byte; lo que
// escribe o lo que es `/api/admin` o `/api/ingesta` exige credencial, salvo en
// desarrollo sin token configurado (fail-open) o en producción con token
// configurado (fail-closed, 503 antes que abierto).
// ─────────────────────────────────────────────────────────────────────────────

import { localeDeRuta, rutaLocal, sinPrefijoLocale } from "@/lib/i18n/rutas";

export const METODOS_ESCRITURA = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Prefijos privilegiados también en LECTURA. */
export const PREFIJOS_PRIVADOS = ["/api/admin", "/api/ingesta"] as const;

/** Páginas privilegiadas: se redirigen a /acceso en vez de devolver 401. */
export const PAGINAS_PRIVADAS = ["/admin", "/ingesta"] as const;

/** Lo único que se atiende sin credencial pese a escribir (si no, no hay forma de entrar). */
export const RUTAS_EXENTAS = ["/api/acceso"] as const;

export type Peticion = {
  metodo: string;
  pathname: string;
  /** La query con su `?` (`req.nextUrl.search`): viaja en el `destino` de la redirección. */
  busqueda?: string;
  autenticado: boolean;
  tokenConfigurado: boolean;
  produccion: boolean;
  origen: string | null; // cabecera Origin
  host: string | null; // cabecera Host
};

export type Decision =
  | { tipo: "pasa" }
  | { tipo: "redirige"; destino: string } // páginas privadas
  | { tipo: "corta"; status: 401 | 403 | 503; error: string; message: string };

/** Tope de longitud del `destino`: una ruta de esta app nunca llega a eso. */
export const DESTINO_MAX = 2048;

/**
 * El `destino` de /acceso, solo si es una ruta de esta app: empieza por una sola `/`
 * (ni `//otro-sitio` ni `/\otro-sitio`, que el navegador trata como otro host), no es
 * una URL absoluta y no lleva caracteres de control ni espacios (el navegador los quita
 * al interpretar la URL, así que `/\t/otro-sitio` acabaría en `//otro-sitio`). La última
 * palabra la tiene el propio analizador de URL: resuelto contra un origen de mentira,
 * el resultado tiene que seguir en ese origen. Cualquier otra cosa vuelve a "/": sin esto,
 * un enlace con `?destino=https://…` sacaría de la app a quien acaba de poner la contraseña.
 */
export function destinoSeguro(destino: string | null | undefined): string {
  if (!destino || destino.length > DESTINO_MAX) return "/";
  if (!destino.startsWith("/")) return "/";
  if (destino.startsWith("//") || destino.startsWith("/\\")) return "/";
  if (/[\u0000-\u0020\u007F]/.test(destino)) return "/";
  if (/^\/%5c/i.test(destino)) return "/";
  let u: URL;
  try {
    u = new URL(destino, "http://origen-propio");
  } catch {
    return "/";
  }
  if (u.origin !== "http://origen-propio" || !u.pathname.startsWith("/")) return "/";
  return `${u.pathname}${u.search}${u.hash}`;
}

export function esEscritura(metodo: string): boolean {
  return METODOS_ESCRITURA.has(metodo);
}

function empiezaPorAlguno(pathname: string, prefijos: readonly string[]): boolean {
  return prefijos.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** Con o sin prefijo de idioma: `/en/admin` es tan privada como `/admin`. */
export function esPrivada(pathname: string): boolean {
  const ruta = sinPrefijoLocale(pathname);
  return empiezaPorAlguno(ruta, PREFIJOS_PRIVADOS) || empiezaPorAlguno(ruta, PAGINAS_PRIVADAS);
}

export function decidirAcceso(p: Peticion): Decision {
  if (RUTAS_EXENTAS.includes(p.pathname as (typeof RUTAS_EXENTAS)[number])) return { tipo: "pasa" };

  if (!esEscritura(p.metodo) && !esPrivada(p.pathname)) return { tipo: "pasa" };

  if (!p.tokenConfigurado) {
    if (p.produccion) {
      return {
        tipo: "corta",
        status: 503,
        error: "auth_no_configurada",
        message: "DATAMAPS_ADMIN_TOKEN no está puesta: la instancia no puede autenticar a nadie",
      };
    }
    return { tipo: "pasa" };
  }

  if (!p.autenticado) {
    if (empiezaPorAlguno(sinPrefijoLocale(p.pathname), PAGINAS_PRIVADAS)) {
      // Con la query: un enlace a /admin/territorios?nivel=…&codigo=… vuelve a esa ubicación tras entrar.
      // En su idioma: de /en/admin se va a /en/acceso.
      const acceso = rutaLocal("/acceso", localeDeRuta(p.pathname));
      return { tipo: "redirige", destino: `${acceso}?destino=${encodeURIComponent(p.pathname + (p.busqueda ?? ""))}` };
    }
    return {
      tipo: "corta",
      status: 401,
      error: "no_autenticado",
      message: "Necesitas iniciar sesión en /acceso",
    };
  }

  if (esEscritura(p.metodo) && p.origen) {
    let hostOrigen: string | null = null;
    try {
      hostOrigen = new URL(p.origen).host;
    } catch {
      hostOrigen = null;
    }
    if (hostOrigen !== p.host) {
      return {
        tipo: "corta",
        status: 403,
        error: "origen_cruzado",
        message: "El origen de la petición no coincide con el host",
      };
    }
  }

  return { tipo: "pasa" };
}

const RE_SERIE_ID = /^\d{1,15}$/;

/**
 * Id de serie si (faceta, query) sirven VALORES de una serie; si no, null. `faceta`
 * es el segmento YA decodificado, tal como lo recibe el handler de la ruta.
 */
export function serieDeFaceta(faceta: string, sp: URLSearchParams): number | null {
  if (faceta !== "datos") return null;
  const serie = sp.get("serie");
  if (!serie || !RE_SERIE_ID.test(serie)) return null;
  return Number(serie);
}
