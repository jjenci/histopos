"use client";

import { forwardRef, useId, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "./cn";
import { Tooltip } from "./Tooltip";
import { propsDeshabilitado } from "./deshabilitadoConMotivo";
import { OBJETIVO_TACTIL } from "./objetivoTactil";

type Size = "sm" | "md";

const SIZES: Record<Size, string> = {
  sm: "h-7 w-7",
  md: "h-8 w-8",
};

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Texto accesible obligatorio: se usa como aria-label y tooltip. */
  label: string;
  icon: ReactNode;
  size?: Size;
  active?: boolean;
  /** Muestra tooltip al hover (por defecto sí). Con `motivoDeshabilitado`, siempre. */
  tooltip?: boolean;
  /**
   * Deshabilita el botón diciendo por qué (D6): `aria-disabled` en vez de `disabled`,
   * enfocable, el motivo como descripción accesible y en el tooltip bajo la etiqueta,
   * y sin efecto con clic, Enter ni Espacio. Manda sobre `disabled`. Ver `Button`.
   */
  motivoDeshabilitado?: string;
}

/** Botón solo-icono con tooltip + aria-label. Sustituye a los emojis de UI. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  function IconButton(
    {
      label,
      icon,
      size = "md",
      active = false,
      tooltip = true,
      motivoDeshabilitado,
      disabled,
      onClick,
      onKeyDown,
      className,
      ...rest
    },
    ref,
  ) {
    const idMotivo = useId();
    const motivo = motivoDeshabilitado || undefined;
    // El motivo se ve aunque el tooltip esté apagado: un deshabilitado mudo es justo lo
    // que se corrige. El `Tooltip` ya no pisa la `ref` de un `Popover`, así que no hay
    // riesgo en mostrarlo también en sus disparadores.
    const contenido = motivo ? (
      <>
        <span className="block">{label}</span>
        <span className="block text-fg-muted">{motivo}</span>
      </>
    ) : tooltip ? (
      label
    ) : null;
    const btn = (
      <button
        ref={ref}
        aria-label={label}
        aria-pressed={active || undefined}
        disabled={motivo ? undefined : disabled}
        className={cn(
          "inline-flex items-center justify-center rounded-md border transition-colors cursor-pointer",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
          "disabled:opacity-50 disabled:cursor-not-allowed",
          "aria-disabled:text-fg-subtle aria-disabled:cursor-not-allowed",
          // 28 o 32 px a la vista; con el dedo, 44 (§4.4).
          OBJETIVO_TACTIL,
          SIZES[size],
          active
            ? "bg-accent text-accent-fg border-accent aria-disabled:bg-transparent aria-disabled:border-transparent"
            : "bg-transparent text-fg-muted border-transparent enabled:not-aria-disabled:hover:text-fg enabled:not-aria-disabled:hover:bg-surface-2",
          className,
        )}
        {...rest}
        {...propsDeshabilitado(motivo, idMotivo, { onClick, onKeyDown }, rest["aria-describedby"])}
      >
        {icon}
        {/* `hidden`: `aria-describedby` lo alcanza igual y no se lee dos veces. */}
        {motivo && (
          <span id={idMotivo} hidden>
            {motivo}
          </span>
        )}
      </button>
    );
    // Siempre dentro del `Tooltip`: así el árbol no cambia cuando aparece el motivo y el
    // botón no se remonta (perdería el foco). Sin contenido, el tooltip no hace nada.
    return <Tooltip content={contenido}>{btn}</Tooltip>;
  },
);
