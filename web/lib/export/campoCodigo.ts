/**
 * El nombre con que la clave de una ubicación sale en lo que se exporta: la primera columna del CSV de
 * Consultas y la propiedad de cada feature del GeoJSON de la vista. Dentro de la app se llama `clave`
 * desde la fase 3 de la generalización (C14b); quien se lleva un fichero lo ha leído siempre con este
 * nombre, y eso no cambia. Es la única aparición del nombre de antes en el código de la app fuera del SQL
 * (`lib/__tests__/codigoIneSoloSql.test.ts`).
 */
export const CAMPO_CODIGO_EXPORTADO = "codigo_ine";
