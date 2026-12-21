// Copia TAL CUAL de `lib/core/vistaHistorica.ts` antes de D9 (fase 4; `gen/04-d8` 16b986ac) para la prueba diferencial del
// tiempo (`tiempoDiferencial.test.ts`): el lado «hoy» decide con las listas escritas a mano (`asOfHoy.ts`). Solo
// cambian las rutas de importación. No se edita.
import { esFuenteHistorica } from "./asOfHoy";

/*
 * Lo que queda de la vista sobre fronteras históricas. La regla de la incidencia 51 (sin
 * métrica y con fronteras históricas no hay nada electoral) ya no es una excepción aquí: sin
 * medida no hay dominio, y lo que una cartografía no admite lo quita el store
 * (`vistaParaCartografia`, `lib/core/datoActivo.ts`).
 */

/**
 * La segunda opinión que vale para estas fronteras, o `null`.
 *
 * Solo hay segunda opinión sobre un mapa de un año (comparar dos fuentes del mismo año es
 * toda la idea, y con CGAZ la pregunta no tiene fecha), tiene que ser ella misma histórica
 * (la pide `/api/geom` con el mismo `asOf`) y no puede ser la que ya se pinta debajo. Es
 * un único sitio porque lo aplican el store, el escritor y el lector de la URL y el
 * escenario guardado: un enlace escrito a mano no debe poder dejar un estado imposible.
 */
export function segundaOpinionValida(
  segunda: string | null | undefined,
  principal: string | null | undefined,
): string | null {
  if (!segunda || segunda === principal) return null;
  return esFuenteHistorica(principal) && esFuenteHistorica(segunda) ? segunda : null;
}

/**
 * ¿Este nivel existe con esta cartografía? Las subregiones son la unión de los países de hoy de
 * una cartografía moderna: con una fuente histórica `/api/geom` las rechaza con un 400, y ese
 * mapa de error no se arregla reintentando.
 */
export function nivelAdmiteFuente(nivel: string, fuente: string | null | undefined): boolean {
  return !(nivel === "subregion" && esFuenteHistorica(fuente));
}
