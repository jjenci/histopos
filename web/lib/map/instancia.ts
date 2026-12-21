import type { Map } from "maplibre-gl";

/**
 * El mapa era un singleton declarado: se montaba una vez y no se desmontaba nunca
 * (`Arquitectura UX` § rendimiento). Con el eje de comparación (Bloque 3) hay DOS
 * instancias mientras se compara: el PRINCIPAL —la coordenada A, el que se maneja,
 * el que enfoca el teclado y el que exporta— y el ESPEJO, pasivo, que pinta la B.
 *
 * Este registro de dos huecos lo escribe `ElectionMap` al crear y al destruir cada
 * instancia, y lo lee quien exporte. NO es una vía para manipular los mapas desde
 * cualquier sitio —el pintado sigue siendo de `ElectionMap`—: es acceso de lectura
 * al canvas ya pintado.
 */
let principal: Map | null = null;
let espejo: Map | null = null;

export function registrarMapa(m: Map | null) {
  principal = m;
}

export function registrarEspejo(m: Map | null) {
  espejo = m;
}

/** El mapa principal (la A). Es lo que había antes del espejo; se conserva por sus lectores. */
export function obtenerMapa(): Map | null {
  return principal;
}

/** Los dos mapas: el espejo es `null` fuera de una comparación. */
export function obtenerMapas(): { principal: Map | null; espejo: Map | null } {
  return { principal, espejo };
}
