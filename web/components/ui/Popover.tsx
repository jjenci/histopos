"use client";

/* @floating-ui expone sus setters de ref (`refs.setReference`/`setFloating`) para
   usarse durante el render: es su API documentada. La regla react-hooks/refs no lo
   contempla, así que se desactiva en este archivo. */
/* eslint-disable react-hooks/refs */

import { cloneElement, useState, type HTMLProps, type ReactElement, type ReactNode, type Ref, type RefObject } from "react";
import {
  useFloating,
  useMergeRefs,
  autoUpdate,
  offset,
  flip,
  shift,
  useClick,
  useDismiss,
  useRole,
  useInteractions,
  FloatingPortal,
  FloatingFocusManager,
} from "@floating-ui/react";

interface PopoverProps {
  /** Se llama solo cuando el popover está abierto: el contenido puede ser caro. */
  content: (cerrar: () => void) => ReactNode;
  children: ReactElement;
  placement?: "top" | "bottom" | "left" | "right" | "bottom-start" | "bottom-end";
  /** Ancho máximo; el linaje anida y a veces necesita más que un tooltip. */
  className?: string;
  /**
   * Rol del panel. `dialog` (por defecto): contenido navegable. `menu`: un menú de
   * opciones (`aria-haspopup="menu"` en el disparador, `role="menu"` en el panel,
   * rotulado por el disparador); las opciones y las flechas entre ellas las pone quien
   * lo rellena.
   */
  rol?: "dialog" | "menu";
  /**
   * Abierto desde fuera (controlado). Sin él, el popover lleva su propio estado y lo abre
   * su disparador. Con él manda quien lo usa, y `alCambiarAbierto` le avisa cuando el
   * popover pide cerrarse (Esc, clic fuera, `cerrar`) o abrirse (su disparador). Lo usa el
   * ⋯ de la cabecera en móvil para abrir «Compartir» o «Exportar», cuyos botones no caben.
   */
  abierto?: boolean;
  alCambiarAbierto?: (abierto: boolean) => void;
  /**
   * A quién vuelve el foco al cerrarse, si no al disparador (lo de siempre). Para un popover
   * anclado a una capa muda, que no puede recibirlo.
   */
  devolverFocoA?: RefObject<HTMLElement | null>;
  /**
   * Con `false` no se cierra solo: ni con Esc, ni al pulsar fuera, ni al irse el foco. Solo
   * lo cierran `cerrar` o `abierto`. Es para un panel que acompaña a la interfaz mientras se
   * usa, como los pasos del onboarding, que piden pulsar fuera de él (la ficha Dato, la
   * cinta, la ⓘ). Su contenido atiende entonces el Esc.
   */
  cierraSolo?: boolean;
  /** Nombre accesible del panel (`aria-label`), cuando el contenido no lo da. */
  etiqueta?: string;
}

/**
 * Popover sobre @floating-ui: se abre al hacer clic y su contenido es NAVEGABLE.
 *
 * `Tooltip` no sirve para esto aunque comparta base. Un tooltip se cierra al mover
 * el ratón y no admite foco dentro, y aquí el contenido lleva enlaces a la fuente y
 * operandos que se despliegan. De ahí `useClick` en vez de `useHover` y el
 * `FloatingFocusManager`, que atrapa el tabulador dentro mientras está abierto.
 */
export function Popover({
  content,
  children,
  placement = "bottom",
  className,
  rol = "dialog",
  abierto,
  alCambiarAbierto,
  devolverFocoA,
  cierraSolo = true,
  etiqueta,
}: PopoverProps) {
  const [abiertoPropio, setAbiertoPropio] = useState(false);
  const open = abierto ?? abiertoPropio;
  const setOpen = (valor: boolean) => {
    if (abierto === undefined) setAbiertoPropio(valor);
    alCambiarAbierto?.(valor);
  };

  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement,
    middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });

  const click = useClick(context);
  const dismiss = useDismiss(context, { enabled: cierraSolo });
  const role = useRole(context, { role: rol });
  const { getReferenceProps, getFloatingProps } = useInteractions([click, dismiss, role]);

  // Como en `Tooltip`: las props del hijo son la base, así que sus manejadores se encadenan
  // con los del popover (el `onClick` del disparador ya no se pisa) y su `ref` se fusiona
  // con la de referencia. React 19: la `ref` de un elemento es una prop más.
  const propsHijo = children.props as HTMLProps<Element> & { ref?: Ref<Element> };
  const ref = useMergeRefs<Element>([refs.setReference, propsHijo.ref]);
  const childWithRef = cloneElement(children, {
    ...getReferenceProps(propsHijo),
    ref,
  } as Record<string, unknown>);

  return (
    <>
      {childWithRef}
      {open && (
        <FloatingPortal>
          {/* `modal={false}`: el popover informa, no bloquea; el usuario debe poder
              seguir leyendo la tabla que hay debajo. */}
          <FloatingFocusManager
            context={context}
            modal={false}
            returnFocus={devolverFocoA ?? true}
            closeOnFocusOut={cierraSolo}
          >
            <div
              ref={refs.setFloating}
              style={floatingStyles}
              {...getFloatingProps()}
              aria-label={etiqueta}
              className={
                className ??
                "z-[1000] w-80 max-w-[calc(100vw-2rem)] max-h-[70vh] overflow-y-auto rounded-lg border border-border-strong bg-surface-2 p-3 text-xs text-fg shadow-xl"
              }
            >
              {content(() => setOpen(false))}
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
}
