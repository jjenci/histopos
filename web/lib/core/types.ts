// De dónde viene el valor de una celda bajo un escenario (docs/nucleo.md § 6). El resto del
// vocabulario del núcleo está en `docs/nucleo.md` y en sus ficheros: medida y lente
// (`medida.ts`), fila y celda (`fila.ts`), vista (`vista.ts`), escenario (`escenario.ts`).

/**
 * De dónde viene el valor de una celda. `real` = dato canónico intacto; el resto
 * = manipulado por el escenario activo. Hace explícito "qué es real vs simulado".
 * - `transformado`: lo movió una operación general de un dominio sobre el territorio
 *   (con una elección, un swing o un trasvase de voto), sin que nadie lo escribiera.
 * - `edit`: el usuario lo escribió (o editó el territorio).
 * - `derivada`: lo recalculó una relación entre campos tras una edición.
 */
export type Origen = "real" | "transformado" | "edit" | "derivada";
