import type { KeyboardEvent } from "react";

/**
 * Una opción de menú (`role="menuitem*"`): la fila entera pulsable, con su foco visible. La
 * comparten el ⋯ de la cabecera del workbench y el ⚙ «Opciones del mapa» en móvil.
 */
export const CLASE_OPCION_MENU =
  "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-fg outline-none hover:bg-surface-2 focus-visible:foco";

/**
 * El teclado de un menú (`Popover rol="menu"`), para colgarlo del `onKeyDown` de su
 * contenido: flechas, Inicio y Fin recorren las opciones (`[role^="menuitem"]`, también
 * las apagadas, que se enfocan para poder leer su motivo) y dan la vuelta en los extremos.
 * Esc cierra y devuelve el foco al disparador, y Tab sale del menú y lo cierra: eso ya lo
 * hacen `useDismiss` y `FloatingFocusManager` dentro de `Popover`.
 */
export function navegarMenu(e: KeyboardEvent<HTMLElement>): void {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
  const opciones = [...e.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
  if (opciones.length === 0) return;
  e.preventDefault();
  const i = opciones.indexOf(document.activeElement as HTMLElement);
  const destino =
    e.key === "Home" ? 0
    : e.key === "End" ? opciones.length - 1
    : e.key === "ArrowDown" ? (i + 1) % opciones.length
    : i < 0 ? opciones.length - 1
    : (i - 1 + opciones.length) % opciones.length;
  opciones[destino]?.focus();
}
