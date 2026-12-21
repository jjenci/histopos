import type maplibregl from "maplibre-gl";

// Estilo base de los mapas: Positron de OpenFreeMap (vector tiles, gratis, ODbL).
export const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";

/** Id de la única capa del estilo de reserva: su fondo. `tintarEstiloBase` (`lib/map/tinteBase.ts`)
 *  la mantiene en `--map-fondo` al cambiar de tema. */
export const CAPA_FONDO_RESERVA = "fondo-reserva";

/**
 * Estilo mínimo de reserva, sin teselas externas: solo un fondo. Se usa cuando el proveedor de
 * teselas no es accesible desde el navegador. Sin teselas no hay tierra ni mar: todo es «fuera
 * de geometría», así que el fondo es `--map-fondo` del tema vigente (`fondo`), y los países los
 * dibuja encima la capa de contexto mundial.
 */
export function estiloReserva(fondo: string): maplibregl.StyleSpecification {
  return {
    version: 8,
    sources: {},
    layers: [{ id: CAPA_FONDO_RESERVA, type: "background", paint: { "background-color": fondo } }],
  };
}

/**
 * Capas de FRONTERA ADMINISTRATIVA INTERNA del mapa base que hay que apagar.
 *
 * Positron (OpenFreeMap) trae sus propias divisiones, de OpenStreetMap: `boundary_3` es
 * `admin_level` 4–6, o sea comunidades y provincias desde zoom 8. Son datos de hoy y no
 * saben nada del escenario: si se mueve Burgos a La Rioja, el mapa dibuja la línea
 * gruesa nueva (capa `padres-line`) y, debajo, la provincia de OSM en su sitio de
 * siempre, contradiciendo lo que el usuario acaba de hacer. Las del mapa base no se
 * pueden mover con el escenario, así que se apagan y las fronteras las dibuja el propio
 * mapa con la geometría efectiva.
 *
 * Ids reales del estilo (comprobados contra el JSON publicado, 2026-10-22):
 * `boundary_3`, `boundary_2`, `boundary_disputed`. Se conservan `boundary_2` (países) y
 * `boundary_disputed` (fronteras en disputa entre países): ninguna es interna y ninguna
 * depende de una reasignación entre provincias o comunidades. La regla es por NIVEL
 * (`boundary_<n>` con n ≥ 3) y no por «todo lo que empiece por boundary_», para no
 * llevarse por delante `boundary_disputed`.
 */
export const esFronteraAdministrativaBase = (id: string): boolean => {
  const m = /^boundary_(\d+)/.exec(id);
  return m !== null && Number(m[1]) >= 3;
};
