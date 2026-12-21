// Los campos de un selector de medida (`MetricPicker`) y de los editores de parámetro que
// registran los dominios (`InterfazDominio.editoresParametro`), para que se vean iguales: como en
// Consultas (PR 24), superficie con el borde de control. Uno que aún falta por elegir (elección,
// indicador) lleva el borde de aviso (`border-warning` sobre `CAMPO_PICKER`); el texto de su
// opción vacía («elección…») ya dice qué falta.

/** Un campo sin el color del borde: se lo pone quien sabe si falta algo. */
export const CAMPO_PICKER = "border rounded px-1 py-0.5 bg-surface-1 text-fg text-2xs placeholder:text-fg-subtle";

/** Un campo con el borde de control. */
export const INPUT_PICKER = `${CAMPO_PICKER} border-control`;
