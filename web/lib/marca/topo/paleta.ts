/**
 * La paleta del topo: tierras, y solo tierras.
 *
 * Ancla en los tres tonos del brief de identidad (`docs/marca.md`:
 * `#3f3a36`, `#b08968`, `#ddb892`) con la calidez de la ilustración de referencia (ocre,
 * teja, marrón oscuro). No hay teal ni azul a propósito: las rampas de datos y el acento
 * de la interfaz son de la coropleta, y la mascota no debe competir con ella. La capa
 * verdosa de la referencia se sustituye por `arcilla`, un gris oliva apagado.
 *
 * El catálogo (`catalogo.ts`) nombra los colores por CLAVE, nunca por hex: cambiar la
 * marca es cambiar esta tabla.
 */
export const PALETA_TOPO = {
  /** El cuerpo del topo y el estrato más profundo. */
  topo: "#4a3328",
  /** La capa superior del montículo. */
  ocre: "#d9a441",
  /** Capa intermedia; también la cerámica roja. */
  teja: "#c8622a",
  /** Capa de transición; cuero, madera. */
  cuero: "#b08968",
  /** Arena; metal apagado. */
  arena: "#ddb892",
  /** Mármol, hueso, cal: las ruinas claras. */
  hueso: "#ece0c4",
  /** Gris oliva: la capa que sustituye al teal de la referencia. */
  arcilla: "#8d8a66",
  /** Hocico, nariz y garras. */
  hocico: "#f0c9a8",
} as const;

export type ClaveColor = keyof typeof PALETA_TOPO;

/**
 * Colores que la mascota NO puede usar (brief §4): el teal de la rampa secuencial y los
 * acentos de la interfaz en oscuro y en claro. Lo comprueba un test contra la paleta.
 */
export const COLORES_PROHIBIDOS: readonly string[] = ["#0d9488", "#38bdf8", "#0369a1", "#7dd3fc"];

export function colorTopo(clave: ClaveColor): string {
  return PALETA_TOPO[clave];
}
