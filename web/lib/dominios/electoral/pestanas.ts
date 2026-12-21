/**
 * Los ids de las pestañas de la ubicación que registra el dominio electoral: Reparto, Pactos y
 * Editar. Sus paneles (componentes) van en su interfaz (`ui/index.tsx`); aquí solo los ids, sin
 * React, para que el registro los ponga en el catálogo (`Dominio.pestanas`) y el store valide la
 * pestaña persistida sin cargar componentes.
 */
export const PESTANA_REPARTO = "reparto";
export const PESTANA_PACTOS = "pactos";
export const PESTANA_EDITAR = "editar";

/** Las tres, en el orden de la tira. */
export const PESTANAS_ELECTORALES: readonly string[] = [PESTANA_REPARTO, PESTANA_PACTOS, PESTANA_EDITAR];
