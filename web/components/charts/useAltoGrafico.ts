"use client";

import { createContext, useContext } from "react";

/**
 * Alto en px del cuerpo del panel de datos (la zona que se desplaza, sin la barra de
 * pestañas). Lo publica `PanelDatos` midiéndolo; fuera del panel vale 0.
 */
export const AltoPanelContext = createContext(0);

/** Parte del alto del panel que se lleva el gráfico; el resto es para selectores y tabla. */
const FRACCION_GRAFICO = 0.5;

/**
 * El alto de un gráfico que vive en el panel de datos, siguiendo al alto del panel.
 *
 * No se mide el «espacio restante» alrededor del gráfico —que es como los gráficos ya
 * resuelven el ANCHO, con `useElementSize`— porque el panel le da a `Series` y a
 * `Dispersión` una columna que SE DESPLAZA (`overflow-auto`), con selectores encima y,
 * en Series, la tabla de grupos debajo. En una columna que se desplaza no hay espacio
 * restante que medir: un `flex-1 min-h-0` alrededor del gráfico le dejaba ~50 px. Lo
 * que sí tiene un alto fijo es el propio cuerpo del panel, y de él sale una fracción.
 *
 * `base` es el suelo: en una pantalla baja, o fuera del panel, el gráfico mide lo que
 * medía siempre.
 */
export function useAltoGrafico(base: number): number {
  const panel = useContext(AltoPanelContext);
  return Math.max(base, Math.round(panel * FRACCION_GRAFICO));
}
