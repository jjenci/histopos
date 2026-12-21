// ─────────────────────────────────────────────────────────────────────────────
// LO DE HOY en lo electoral (generalización, fase 5): donde la generalización cambiaría algo que hoy
// se ve (escaños, cifras, paneles, lo guardado), la app sigue haciendo lo de hoy hasta que decida el
// dueño. Regla del proyecto: lo electoral que se ve no cambia sin su decisión. Cada interruptor dice
// qué hace hoy la app, qué haría lo nuevo, el caso con sus cifras y qué decisión lo quita. Al decidir,
// el interruptor se pone como diga el dueño y se borra su código (este fichero entero cuando no quede
// ninguno), como `lib/datos/herencia.ts` en la fase 4.
//
// Se leen SOLO aquí (`modoSimulacion`) y en el servidor del veredicto
// (`servidor/veredicto.ts`, `conservaHoy`) y en `capacidades.ts` (`publicadoComoHoy`); quien los usa (el motor, la consulta del resultado) recibe
// lo leído como parámetro, así que sigue siendo puro y los tests lo prueban en los dos modos.
// ─────────────────────────────────────────────────────────────────────────────

import type { ModoSimulacion } from "./motor/simular";

export interface Conservar {
  /**
   * HOY (`false`) la simulación reparte los escaños por PARTIDO canónico: dos candidaturas de una
   * circunscripción que comparten partido suman sus votos antes de repartir. Con `true`, por
   * CANDIDATURA, tal como compitieron (el cambio de un partido se reparte entre sus candidaturas en
   * proporción): la simulación sin cambios da lo publicado en las 10 generales.
   * Lo que cambia al encenderlo (la lista entera, con las cifras, en
   * `__tests__/fixtures/simulacion/candidaturas-compartidas.tsv`): Navarra, donde EH Bildu (Amaiur en
   * 2011) y Geroa Bai comparten partido canónico en seis de las diez generales. Sin cambios, 2015-12-20
   * pasa de PP 2, Podemos 1, Bildu 1, PSOE 1 a lo publicado (PP 2, Podemos 2, PSOE 1) y 2019-04-28 de
   * NA+ 2, PSOE 1, Bildu 1, Podemos 1 a lo publicado (NA+ 2, PSOE 2, Podemos 1); con swing, trasvases
   * o ediciones puede cambiar también en 2011 y 2016.
   * Lo quita la decisión D-1 del dueño (`planes/fase5-revision.md` § 6): encender el motor por
   * candidatura, o quedarse con el reparto por partido.
   */
  simularPorCandidatura: boolean;
  /**
   * HOY (`true`) el Senado, las europeas y las municipales se enseñan con sus escaños PUBLICADOS, su
   * motivo escrito y sus Pactos de siempre (los perfiles de `perfilPublicadoDeHoy`, `lib/core/eleccion.ts`),
   * aunque su regla de la BD reproduzca lo publicado. Con `false` decide solo el veredicto (decisión 9):
   * una jurisdicción con perfil cuya regla reproduce se SIMULA como el Congreso.
   * Lo que cambia al apagarlo: nada en el PC (no hay Senado, europeas ni municipales cargadas). En el
   * servidor, las europeas (D'Hondt sin barrera, circunscripción única: su regla las reproduce si sus
   * votos por candidatura están cargados) y las municipales (D'Hondt con el 5 % en cada municipio; los
   * de listas abiertas y los empates por sorteo quedan fuera de la comparación) pasarían a simularse: con
   * Editar, Escenarios, Reparto simulado y Pactos de toda la cámara en vez del hemiciclo publicado (y
   * en municipales, el pleno de cada ayuntamiento). El Senado no cambia: su método no tiene motor.
   * Lo quita la decisión del dueño sobre la decisión 9 en las jurisdicciones con perfil (europeas y
   * municipales simulables o no) y sobre cómo se simula un pleno por ayuntamiento.
   */
  publicadoComoHoy: boolean;
}

/** Los interruptores tal como están hoy. */
export const CONSERVAR: Readonly<Conservar> = { simularPorCandidatura: false, publicadoComoHoy: true };

/** El modo de la simulación que se ve: el único sitio que lee `simularPorCandidatura`. */
export function modoSimulacion(c: Readonly<Conservar> = CONSERVAR): ModoSimulacion {
  return { porCandidatura: c.simularPorCandidatura };
}

/**
 * LA ELECCIÓN GUARDADA SI EL TIEMPO DICE OTRA (fase 5, P8a1; mudado aquí en P8a2). HOY (`true`) se ve la
 * elección guardada (`eleccionId`, la caché) cuando el tiempo de la vista dice otra: la cinta movida
 * mirando un indicador, un enlace con `el=` y un `ae=` de otra legislatura. Con `false`, la vigente en el
 * año de la cinta (`eleccionVista.ts`).
 * Lo quita la decisión 15 del dueño (D-5, P8a3): que elegir una elección mueva el tiempo y `eleccionId`
 * salga del estado.
 */
export const ELECCION_GUARDADA_SI_DISCREPA = true;
