// Texto del usuario dentro de un patrón LIKE/ILIKE.
//
// Parametrizar la consulta evita la inyección de SQL, pero NO la de comodines: `%` y
// `_` siguen siendo sintaxis del patrón aunque viajen como parámetro, así que buscar
// «%%» o «__» casaba con todas las filas. Aquí se escapan para que se busquen como
// los caracteres que son.

/** Carácter de escape. Es el que Postgres usa por defecto; las consultas lo declaran
 *  igualmente con `ESCAPE` para no depender de ese defecto. */
export const ESCAPE_LIKE = "\\";

/** `texto` con `%`, `_` y el propio escape neutralizados: casa solo consigo mismo. */
export function escaparLike(texto: string): string {
  return texto.replace(/[\\%_]/g, (c) => ESCAPE_LIKE + c);
}

/** Patrón «contiene `texto`», con el texto tomado al pie de la letra. */
export function patronContiene(texto: string): string {
  return `%${escaparLike(texto)}%`;
}
