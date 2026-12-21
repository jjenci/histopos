// Lo que comparten los paneles para pintar textos del diccionario.

import { Fragment, type ReactNode } from "react";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import type { Locale } from "@/lib/i18n/rutas";

const MARCA = /<(\w+)>(.*?)<\/\1>/g;

/**
 * Pinta un mensaje con marcas (`Tramos de <b>{nombre}</b> con color`): así la frase sigue siendo
 * una sola clave y cada idioma pone la negrita donde le toque. `marcas` dice cómo se pinta cada
 * una; una marca sin entrada se queda en su texto. No es HTML: nada se interpreta salvo esto.
 */
export function conMarcas(texto: string, marcas: Record<string, (contenido: string) => ReactNode>): ReactNode {
  const piezas: ReactNode[] = [];
  let hasta = 0;
  for (const m of texto.matchAll(MARCA)) {
    if (m.index > hasta) piezas.push(texto.slice(hasta, m.index));
    const pintar = marcas[m[1]];
    piezas.push(<Fragment key={m.index}>{pintar ? pintar(m[2]) : m[2]}</Fragment>);
    hasta = m.index + m[0].length;
  }
  if (hasta < texto.length) piezas.push(texto.slice(hasta));
  return piezas;
}

/** El nombre de un nivel (`provincia`) en minúsculas: «unidad superior (provincia)». */
export function nombreDeNivel(nivel: string, espanol: string, locale: Locale): string {
  return etiquetaCatalogo("nivel", nivel, "label_sing", espanol, locale).toLowerCase();
}
