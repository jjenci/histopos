/**
 * Los tokens de color de la interfaz, ya resueltos (docs/diseno-producto.md §4.1 y §4.2), para
 * lo que no entiende `var(--x)`: el color de una serie que también pinta una muestra en la
 * leyenda, un PNG exportado o un cálculo de contraste.
 *
 * No es un segundo lector: es una vista de `lib/map/tokensMapa.ts`, que ya lee de `<html>` las
 * superficies, los textos, el borde y la paleta categórica con su reserva por tema (y lo coteja
 * con `globals.css` en `tokensMapa.test.ts`). Aquí solo se escoge lo que usa la interfaz.
 *
 * - `leerTokens()` lee una vez (fuera de React: el export PNG).
 * - `useTokens()` (en `useTokens.ts`, `"use client"`) devuelve los vigentes y re-renderiza al
 *   cambiar de tema, con la misma identidad mientras no cambian.
 * - `colorCategoria(i, tokens)`: el color del i-ésimo elemento de una lista con identidad
 *   (sujetos de Series, puntos de Dispersión sin partido). Orden fijo y nunca ciclado: del 9.º
 *   en adelante, el color de «Otros».
 */
import { leerTokensMapa, type TemaMapa, type TokensMapa } from "@/lib/map/tokensMapa";

export interface TokensUI {
  tema: TemaMapa;
  fg: string;
  fgMuted: string;
  fgSubtle: string;
  border: string;
  surface0: string;
  surface1: string;
  surface2: string;
  surface3: string;
  accent: string;
  focus: string;
  /** `--cat-1…8`: identidad, en orden fijo (§4.2). */
  cat: readonly string[];
}

/** Cuántas categorías tienen color propio (§4.2: ocho, nunca cicladas). */
export const MAX_CATEGORIAS = 8;

/** Lo que usa la interfaz de una lectura de los tokens del tema. */
export function tokensUI(t: TokensMapa): TokensUI {
  return {
    tema: t.tema,
    fg: t.fg,
    fgMuted: t.fgMuted,
    fgSubtle: t.fgSubtle,
    border: t.border,
    surface0: t.surface0,
    surface1: t.surface1,
    surface2: t.surface2,
    surface3: t.surface3,
    accent: t.accent,
    focus: t.focus,
    cat: t.cat,
  };
}

/** Los tokens vigentes en `<html>` (sin hoja de estilos, los de su tema en `globals.css`). */
export function leerTokens(): TokensUI {
  return tokensUI(leerTokensMapa());
}

/**
 * «Otros»: lo que pasa de las ocho categorías, o lo que no tiene identidad propia. Neutro
 * (`--fg-subtle`, ≥ 3:1 sobre las superficies en los dos temas) para que no se confunda con
 * ninguna categoría ni con un color de partido.
 */
export function colorOtros(t: Pick<TokensUI, "fgSubtle">): string {
  return t.fgSubtle;
}

/** Color de la categoría `i` (desde 0): `--cat-(i+1)` hasta la octava; después, «Otros». */
export function colorCategoria(i: number, t: Pick<TokensUI, "cat" | "fgSubtle">): string {
  return i >= 0 && i < MAX_CATEGORIAS && t.cat[i] ? t.cat[i] : colorOtros(t);
}

// El hook vive en `useTokens.ts`, marcado `"use client"`, como `useTokensMapa`: este módulo
// no importa React.
export { useTokens } from "./useTokens";
