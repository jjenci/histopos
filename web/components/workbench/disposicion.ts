import { catalogo } from "@/lib/core/medida";
import type { WbDockTab, WbDrawerTab, WbPanelTab, WbVista } from "@/lib/store/types";

/**
 * Medidas y vocabulario del panel de datos: la columna a la derecha del mapa que
 * reúne lo que antes eran la tarjeta del inspector y el cajón de análisis.
 *
 * Viven aparte de `PanelDatos.tsx` porque las usa también el store (acotado del
 * ancho, validación de lo persistido), y el store no debe importar componentes.
 */

/**
 * Pestañas de análisis de toda la vista (lo que era el cajón de abajo). Son del núcleo y el store
 * las conoce por su id: la selección de una ubicación no las cambia por el Inspector
 * (`seguirSeleccion`) y son las que viajan en el `panel=` del enlace. El registro de paneles
 * (`components/panels/registry.tsx`) las pone en su zona `analisis`; lo comprueba su test.
 */
export const PESTANAS_ANALISIS: readonly WbDrawerTab[] = ["tabla", "series", "scatter"];

/**
 * Las pestañas de la ubicación que son del núcleo. Las de un dominio las declara él
 * (`Dominio.pestanas`) y llegan con el catálogo; el orden de la tira lo da el registro de paneles.
 */
export const PESTANAS_UBICACION_NUCLEO: readonly WbDockTab[] = ["inspector", "json"];

export function esPestanaAnalisis(t: WbPanelTab): t is WbDrawerTab {
  return (PESTANAS_ANALISIS as readonly string[]).includes(t);
}

/**
 * ¿Es una pestaña registrada: una del núcleo o una de un dominio encendido (`CatalogoMedidas.pestanas`)?
 * Valida lo persistido (el navegador, una vista guardada) sin importar el registro de paneles, que
 * son componentes. Una que se registra pero no se ve con lo que se mira (Reparto con un indicador)
 * la resuelve quien la pinta, que cae en la primera visible (`pestanaVisible`).
 */
export function esPestanaRegistrada(x: unknown): x is WbPanelTab {
  return (
    typeof x === "string" &&
    ((PESTANAS_UBICACION_NUCLEO as readonly string[]).includes(x) ||
      (PESTANAS_ANALISIS as readonly string[]).includes(x) ||
      catalogo().pestanas().includes(x))
  );
}

export const VISTAS: readonly WbVista[] = ["mapa", "dividida", "datos"];

/**
 * Ancho del panel en la vista dividida, POR DEFECTO. Más que los 360 px de la antigua
 * tarjeta del inspector: ahora también caben la tabla y las series, que con menos se
 * quedan en dos columnas. Es el arranque y el valor al que vuelve el doble clic.
 */
export const ANCHO_PANEL = 440;
/** Suelo del arrastre: Reparto y Pactos se aprietan por debajo. */
export const ANCHO_MIN_PANEL = 320;
/**
 * Techo del arrastre. Red de seguridad para un valor persistido o corrupto, no el
 * límite real: quien arrastra está además acotado por el ancho del lienzo.
 */
export const ANCHO_MAX_PANEL = 1400;
/**
 * Franja de mapa que la vista dividida deja ver siempre. Quien quiera solo datos
 * tiene su propia vista; la dividida no debe poder degenerar en ella a base de arrastrar.
 */
export const MARGEN_MAPA = 240;
