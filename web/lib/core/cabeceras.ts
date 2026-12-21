// ─────────────────────────────────────────────────────────────────────────────
// Cabeceras de seguridad y Content-Security-Policy. Núcleo puro: sin `next`, sin
// `process.env`, sin `node:crypto`, para poder probarlo sin servidor.
//
// La política va SIN nonce. Las páginas se prerenderizan (`app/raiz.tsx`: un layout raíz
// por idioma para que `<html lang>` sea estático), y un nonce por petición obliga a leer
// `headers()` en el layout raíz y a renderizar cada página en cada visita. Sin nonce,
// `script-src` necesita `'unsafe-inline'`: Next inyecta scripts inline de hidratación que
// no se pueden hashear de antemano, y el script antiparpadeo del tema también lo es. Lo que
// la política sigue cerrando: scripts, marcos, objetos, formularios y `<base>` de otro
// origen, y a qué hosts puede hablar el navegador (`connect-src`, `img-src`).
//
// Los hosts externos son los de las constantes del mapa (`lib/map/estilo.ts`,
// `lib/map/geografiaBase.ts`). Van escritos aquí, y no importados de allí, para que el proxy
// no cargue con el mapa y el diccionario; `lib/__tests__/cabeceras.test.ts` comprueba que son
// exactamente los orígenes de esas constantes: añadir un proveedor de teselas sin pasar por
// aquí rompe el test, no el navegador del visitante.
// ─────────────────────────────────────────────────────────────────────────────

/** Orígenes externos a los que el navegador pide estilo, teselas, glifos, sprites y relieve. */
export const ORIGENES_MAPA: readonly string[] = ["https://tiles.openfreemap.org", "https://s3.amazonaws.com"];

export type ModoCsp = "aplicar" | "informe" | "off";

/** `DATAMAPS_CSP` → modo. Cualquier otra cosa (o nada) aplica la política. */
export function modoCspDe(valor: string | undefined): ModoCsp {
  if (valor === "informe" || valor === "off") return valor;
  return "aplicar";
}

export type OpcionesCsp = {
  /** `next dev`: HMR por websocket y `eval` de los source maps. */
  desarrollo: boolean;
  /**
   * El sitio se sirve por HTTPS: solo entonces va `upgrade-insecure-requests`. Por HTTP (la
   * imagen de producción vista por loopback o por la red privada) subiría a HTTPS las peticiones
   * al propio servidor, que no lo habla, y la página se quedaría sin scripts ni datos.
   */
  https: boolean;
};

/**
 * La política, como valor de cabecera. Lo que necesita MapLibre: workers desde `blob:`,
 * imágenes `data:`/`blob:` (sprites, `createImageBitmap`) y `connect-src` a los hosts de
 * teselas (las pide con `fetch`). `style-src 'unsafe-inline'`: MapLibre y los `style={}` de
 * React escriben atributos de estilo; no hay nonce para atributos.
 */
export function politicaCsp(o: OpcionesCsp): string {
  const mapa = ORIGENES_MAPA.join(" ");
  const directivas = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${o.desarrollo ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${mapa}`,
    `connect-src 'self' ${mapa}${o.desarrollo ? " ws: wss:" : ""}`,
    "worker-src 'self' blob:",
    "child-src blob:",
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (o.https) directivas.push("upgrade-insecure-requests");
  return directivas.join("; ");
}

export type OpcionesCabeceras = {
  /** La política ya construida, o `null` para no mandar CSP (rutas `/api/*`, modo `off`). */
  csp: string | null;
  modo: ModoCsp;
  produccion: boolean;
  /** La petición llegó por HTTPS (proxy delante) o el sitio se sirve por HTTPS. */
  https: boolean;
};

/** Un año; `includeSubDomains` porque el sitio vive en la raíz del dominio. Sin `preload`. */
export const HSTS = "max-age=31536000; includeSubDomains";

/**
 * Las cabeceras que lleva toda respuesta. `Strict-Transport-Security` solo en producción y
 * por HTTPS: mandarla por HTTP no hace nada y, en un host de pruebas, una HSTS errónea se
 * queda en el navegador un año.
 */
export function cabecerasSeguridad(o: OpcionesCabeceras): Record<string, string> {
  const h: Record<string, string> = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "Cross-Origin-Opener-Policy": "same-origin",
  };
  if (o.csp && o.modo !== "off") {
    h[o.modo === "informe" ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy"] = o.csp;
  }
  if (o.produccion && o.https) h["Strict-Transport-Security"] = HSTS;
  return h;
}

/** Las rutas de API devuelven JSON: no ejecutan scripts y no necesitan CSP. */
export function llevaCsp(pathname: string): boolean {
  return !(pathname === "/api" || pathname.startsWith("/api/"));
}
