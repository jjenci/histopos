import { cartografiaDe, segundaOpinionValida as segundaOpinionValidaDe } from "@/lib/core/cartografia";

/*
 * Lo que queda de la vista sobre fronteras históricas. La regla de la incidencia 51 (sin
 * métrica y con fronteras históricas no hay nada electoral) ya no es una excepción aquí: sin
 * medida no hay dominio, y lo que una cartografía no admite lo quita el store
 * (`vistaParaCartografia`, `lib/core/datoActivo.ts`).
 *
 * Desde la fase 6 (H3a) las dos preguntas son por capacidad de la cartografía
 * (`lib/core/cartografia.ts`), no por su nombre. El fichero se va cuando `niveles` del catálogo sea
 * real (entonces «este nivel existe con esta cartografía» se lee de ahí) y no le queden llamantes.
 */

/**
 * La segunda opinión que vale para estas fronteras, o `null`: las dos con fecha y distintas
 * (`segundaOpinionValida` del contrato). Envoltorio por id para quien aún no tiene la cartografía:
 * sin consumidores en lib/store ni lib/vista; lo borra el cierre.
 */
export function segundaOpinionValida(
  segunda: string | null | undefined,
  principal: string | null | undefined,
): string | null {
  return segunda && segundaOpinionValidaDe(cartografiaDe(principal), cartografiaDe(segunda)) ? segunda : null;
}

/**
 * ¿Este nivel existe con esta cartografía? Las subregiones son la unión de los países de hoy de
 * una cartografía sin fecha: con una con fecha `/api/geom` las rechaza con un 400, y ese mapa de
 * error no se arregla reintentando.
 */
export function nivelAdmiteFuente(nivel: string, fuente: string | null | undefined): boolean {
  return !(nivel === "subregion" && cartografiaDe(fuente)?.conFecha === true);
}
