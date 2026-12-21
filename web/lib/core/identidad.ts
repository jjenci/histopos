// ─────────────────────────────────────────────────────────────────────────────
// La identidad del producto en un solo sitio: el nombre con el que firma los exports y
// las páginas legales (el mismo que `appNav.marca` y `seo.sitio` del diccionario) y las
// rutas de esas páginas. Quién lo edita (titular, contacto, NIF…) NO va aquí: sale del
// entorno (`lib/core/legal.ts`).
// ─────────────────────────────────────────────────────────────────────────────

export const NOMBRE_PRODUCTO = "Histopos";

/** Las páginas legales, en el orden del pie. Las claves de i18n cuelgan de `legal.<clave>`. */
export const PAGINAS_LEGALES = [
  { clave: "avisoLegal", ruta: "/aviso-legal" },
  { clave: "privacidad", ruta: "/privacidad" },
  { clave: "condicionesApi", ruta: "/condiciones-api" },
  { clave: "licenciaExports", ruta: "/licencia-exports" },
  { clave: "licencias", ruta: "/licencias" },
] as const;

export type ClavePaginaLegal = (typeof PAGINAS_LEGALES)[number]["clave"];

export const RUTAS_LEGALES: readonly string[] = PAGINAS_LEGALES.map((p) => p.ruta);

export const RUTA_LICENCIAS = "/licencias";
export const RUTA_LICENCIA_EXPORTS = "/licencia-exports";

/** La página de derechos de OpenStreetMap, que la ODbL obliga a enlazar. */
export const URL_OSM_COPYRIGHT = "https://www.openstreetmap.org/copyright";
export const URL_OPENFREEMAP = "https://openfreemap.org";
