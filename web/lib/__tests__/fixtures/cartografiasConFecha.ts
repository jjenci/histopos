/**
 * Los nombres de las cartografías con fecha de la foto de los tests (`fixtures/metaDato.json`,
 * `cartografias`), para los tests que las nombran. Desde D9 (fase 4) la app no tiene estas
 * constantes: qué cartografía tiene fecha lo declara la BD (`lib/core/cartografias.ts`).
 */

/** La cartografía con fecha que dibuja la interpretación por defecto (OpenHistoricalMap). */
export const FUENTE_FRONTERAS_HIST = "openhistoricalmap";

/** Las cartografías con interpretación propia de la foto, en su orden. */
export const FUENTES_HIST_INTERPRETACION = ["cliopatria", "cshapes_2_0", "historical_basemaps"] as const;
