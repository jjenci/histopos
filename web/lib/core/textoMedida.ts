/**
 * Cómo se escribe una medida en texto: `<prefijo>:<resto>`, con `,` entre los elementos de una
 * lista (`pct_votos:PSOE`, `grupo_pct:PSOE,SUMAR`, `ind:pib`). Es el `d=` de un enlace y la clave
 * de una medida de dominio (`claveMedida`, `lib/core/medida.ts`). Un valor que contuviera
 * cualquiera de los dos separadores haría ambiguo el texto, y la medida se declara no expresable
 * en vez de producir un texto que se lee mal.
 *
 * Aparte de `medida.ts` para que los descriptores del núcleo y de los dominios lo usen sin
 * importar el catálogo.
 */

/** Entre el prefijo y el resto, y entre las partes del resto. */
export const SEP_MEDIDA = ":";
/**
 * El prefijo del indicador del núcleo: su texto (`ind:pib`), su clave de medida (`ind:<clave
 * efectiva>`) y la de su celda en una fila (`lib/core/fila.ts`, `claveDeRanura`).
 */
export const PREFIJO_INDICADOR = "ind";
/** Entre los elementos de una lista (las siglas de un grupo). */
export const SEP_LISTA_MEDIDA = ",";

/** ¿El valor lleva algún separador? Entonces no cabe en el texto de una medida. */
export const textoInseguro = (s: string): boolean => s.includes(SEP_MEDIDA) || s.includes(SEP_LISTA_MEDIDA);
