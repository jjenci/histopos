// ─────────────────────────────────────────────────────────────────────────────
// La atribución del mapa base, explícita en el control de MapLibre. La ODbL de
// OpenStreetMap exige «© OpenStreetMap contributors» con enlace a su página de
// derechos, y OpenFreeMap pide su crédito; antes se confiaba en lo que declarase el
// estilo JSON del proveedor, que nadie había verificado en el navegador.
// ─────────────────────────────────────────────────────────────────────────────

import { URL_OPENFREEMAP, URL_OSM_COPYRIGHT } from "@/lib/core/identidad";

export const ATRIBUCION_OSM = `&copy; <a href="${URL_OSM_COPYRIGHT}" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>`;
export const ATRIBUCION_OPENFREEMAP = `<a href="${URL_OPENFREEMAP}" target="_blank" rel="noopener noreferrer">OpenFreeMap</a>`;

/** Para `attributionControl.customAttribution`: MapLibre las muestra sin repetir las del estilo. */
export const ATRIBUCIONES_MAPA: readonly string[] = [ATRIBUCION_OSM, ATRIBUCION_OPENFREEMAP];
