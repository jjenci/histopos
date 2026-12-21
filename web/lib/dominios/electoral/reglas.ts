/**
 * Las reglas de reparto por defecto de una simulación electoral, en un solo sitio (UI-48): antes
 * la barrera del 3 % estaba escrita en cada panel que la usaba (Escenarios, Reparto, Pactos y
 * Editar) y en el store.
 *
 * pendiente fase 5: la regla de cada elección ya está en la BD (`elections.regla_reparto`, 156:
 * `umbral_pct`); la simulación la leerá de ahí y esta constante quedará como reserva de una
 * elección sin regla.
 */

/** La barrera por defecto, como fracción de los votos válidos: la del Congreso, 3 %. */
export const BARRERA_POR_DEFECTO = 0.03;
