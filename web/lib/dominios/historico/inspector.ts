/**
 * Lo que el dominio histórico aporta al Inspector sin React (`Dominio`): los ids de sus secciones.
 * Los componentes van en su interfaz (`ui/index.tsx`), que además pone la ficha de `hist.*` encima
 * de los campos.
 */

/** Jefatura del Estado y del Gobierno vigentes del país enfocado (`hist.tenure`). */
export const SECCION_GOBIERNO = "gobierno";
/** Las alianzas y organizaciones de las que el país enfocado es miembro (`hist.relation`). */
export const SECCION_PERTENENCIAS = "pertenencias";

/** Los ids de sus secciones, en el orden de su interfaz. */
export const SECCIONES_HISTORICAS: readonly string[] = [SECCION_GOBIERNO, SECCION_PERTENENCIAS];
