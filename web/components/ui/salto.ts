/**
 * Un enlace de salto (§9.1): invisible hasta que tiene el foco, y entonces arriba a la
 * izquierda, por encima de todo (`z-skip`). Lo usan el Workbench y la portada.
 */
export const CLASE_SALTO =
  "sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-skip focus:rounded-md focus:border focus:border-accent focus:bg-surface-1 focus:px-3 focus:py-1.5 focus:text-xs focus:text-fg";
