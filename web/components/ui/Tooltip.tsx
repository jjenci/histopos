"use client";

/* @floating-ui expone sus setters de ref (`refs.setReference`/`setFloating`) para
   usarse durante el render: es su API documentada. La regla react-hooks/refs no lo
   contempla, así que se desactiva en este archivo. */
/* eslint-disable react-hooks/refs */

import {
  cloneElement,
  useState,
  type HTMLProps,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";
import {
  useFloating,
  useMergeRefs,
  autoUpdate,
  offset,
  flip,
  shift,
  useHover,
  useFocus,
  useDismiss,
  useRole,
  useInteractions,
  FloatingPortal,
  safePolygon,
} from "@floating-ui/react";

interface TooltipProps {
  content: ReactNode;
  children: ReactElement;
  placement?: "top" | "bottom" | "left" | "right";
  /** Retraso de apertura en ms (por defecto 150). */
  delay?: number;
}

/**
 * Tooltip ligero sobre @floating-ui. Envuelve un único elemento interactivo.
 *
 * Se abre al pasar el ratón y al llegar con el TECLADO (`useFocus`), también sobre un
 * botón con `aria-disabled`: es lo que deja leer el motivo de un deshabilitado
 * (`motivoDeshabilitado` de `Button`/`IconButton`), que sigue siendo enfocable.
 *
 * Transparente para el hijo: su `ref` y sus manejadores se FUSIONAN con los del
 * tooltip, no se pisan. Antes la `ref` se sustituía, y un `IconButton` disparador de un
 * `Popover` perdía la del `Popover` (el panel salía en la esquina superior izquierda).
 */
export function Tooltip({ content, children, placement = "top", delay = 150 }: TooltipProps) {
  const [open, setOpen] = useState(false);
  // Sin contenido no se escucha al hijo, así que nada cerraría un tooltip que quedara
  // abierto (el motivo desaparece con el ratón encima) y reaparecería solo, fuera de
  // sitio, cuando el contenido volviera. Se cierra aquí, en el render.
  if (!content && open) setOpen(false);

  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement,
    middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });

  const hover = useHover(context, { delay: { open: delay, close: 0 }, handleClose: safePolygon() });
  const focus = useFocus(context);
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: "tooltip" });
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, focus, dismiss, role]);

  // React 19: la `ref` de un elemento es una prop más.
  const propsHijo = children.props as HTMLProps<Element> & { ref?: Ref<Element> };
  const ref = useMergeRefs<Element>([refs.setReference, propsHijo.ref]);

  if (!content) return children;

  // Con las props del hijo como base, `getReferenceProps` encadena sus manejadores con
  // los del tooltip, y lo que el hijo declare (su `aria-describedby`) manda.
  const childWithRef = cloneElement(children, {
    ...getReferenceProps(propsHijo),
    ref,
  } as Record<string, unknown>);

  return (
    <>
      {childWithRef}
      {open && (
        <FloatingPortal>
          <div
            ref={refs.setFloating}
            style={floatingStyles}
            {...getFloatingProps()}
            className="z-[1000] max-w-xs rounded-md border border-border-strong bg-surface-2 px-2 py-1 text-xs text-fg shadow-lg pointer-events-none"
          >
            {content}
          </div>
        </FloatingPortal>
      )}
    </>
  );
}
