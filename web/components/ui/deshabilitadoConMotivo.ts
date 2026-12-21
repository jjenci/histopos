import type { KeyboardEvent, KeyboardEventHandler, MouseEvent, MouseEventHandler } from "react";

// «Deshabilitado con motivo» (D6, docs/diseno-producto.md §5.1 y §9.2). Un `disabled`
// nativo no recibe foco ni eventos de ratón: el porqué de que algo esté apagado no se
// podía leer ni con el teclado ni con un lector de pantalla. Aquí el control sigue
// enfocable y anunciado («no disponible» + el motivo como descripción), pero no hace
// NADA: ni con clic, ni con Enter o Espacio, ni enviando el formulario que lo contiene.
//
// Es lógica pura (sin hooks) para que la compartan `Button`, `IconButton` y las filas
// de menú que no son un `Button` (las opciones de «Exportar»): quien la usa pone el id
// del elemento que lleva el motivo, oculto o visible según le convenga.

export interface ManejadoresActivacion<E extends HTMLElement> {
  onClick?: MouseEventHandler<E>;
  onKeyDown?: KeyboardEventHandler<E>;
}

export interface PropsDeshabilitado<E extends HTMLElement> extends ManejadoresActivacion<E> {
  "aria-disabled"?: true;
  "aria-describedby"?: string;
}

/** Enter y Espacio activan un `<button>`: el navegador los convierte en un `click`. */
const esActivacion = (e: KeyboardEvent) => e.key === "Enter" || e.key === " ";

function neutralizarClic(e: MouseEvent) {
  // `preventDefault` cancela también la activación: un `type="submit"` no envía su
  // formulario (ni con el Enter implícito de un campo, que es un `click` sintético).
  e.preventDefault();
  // Un `disabled` nativo no entrega el clic a nadie; el padre tampoco debe enterarse.
  e.stopPropagation();
}

/**
 * Props para un control deshabilitado CON motivo. Sin motivo devuelve los manejadores
 * tal cual. `describedby` se suma al que ya trajera el control, no lo pisa.
 */
export function propsDeshabilitado<E extends HTMLElement>(
  motivo: string | undefined,
  idMotivo: string,
  { onClick, onKeyDown }: ManejadoresActivacion<E>,
  describedby?: string,
): PropsDeshabilitado<E> {
  if (!motivo) return { onClick, onKeyDown };
  return {
    "aria-disabled": true,
    "aria-describedby": describedby ? `${describedby} ${idMotivo}` : idMotivo,
    onClick: neutralizarClic,
    onKeyDown: (e) => {
      if (esActivacion(e)) {
        // Ni el `click` que fabricaría el navegador ni un oyente global de Enter
        // (diálogos que confirman con Enter) deben ver la tecla.
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      // Las demás teclas siguen su curso: flechas de una barra, Escape de un diálogo…
      onKeyDown?.(e);
    },
  };
}
