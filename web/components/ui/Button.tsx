"use client";

import { forwardRef, useId, type ButtonHTMLAttributes } from "react";
import { cn } from "./cn";
import { Tooltip } from "./Tooltip";
import { propsDeshabilitado } from "./deshabilitadoConMotivo";
import { TAMANOS_BOTON, type TamanoBoton } from "./botonClases";

type Variant = "primary" | "default" | "ghost" | "danger";
type Size = TamanoBoton;

// El `hover` solo cuando el botón se puede pulsar (`enabled:not-aria-disabled:`): sin
// `pointer-events-none`, un deshabilitado recibe el ratón —para que su tooltip se abra—
// y no debe iluminarse como si respondiera.
const VARIANTS: Record<Variant, string> = {
  primary:
    "bg-accent text-accent-fg border-accent enabled:not-aria-disabled:hover:bg-accent-hover enabled:not-aria-disabled:hover:border-accent-hover",
  default:
    "bg-surface-2 text-fg border-border enabled:not-aria-disabled:hover:border-border-strong enabled:not-aria-disabled:hover:bg-surface-1",
  ghost:
    "bg-transparent text-fg-muted border-transparent enabled:not-aria-disabled:hover:text-fg enabled:not-aria-disabled:hover:bg-surface-2",
  danger:
    "bg-transparent text-danger border-transparent enabled:not-aria-disabled:hover:bg-danger-soft",
};

const ACTIVO =
  "bg-accent text-accent-fg border-accent enabled:not-aria-disabled:hover:bg-accent-hover";

/**
 * Deshabilitado CON motivo: `fg-subtle` y sin opacidad global (§5.1). Un relleno de
 * acento (primario, activo) se apaga a superficie: texto tenue sobre acento no se lee.
 */
const CON_MOTIVO =
  "aria-disabled:text-fg-subtle aria-disabled:cursor-not-allowed aria-disabled:bg-surface-2 aria-disabled:border-border";
const CON_MOTIVO_SIN_RELLENO = "aria-disabled:text-fg-subtle aria-disabled:cursor-not-allowed";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  active?: boolean;
  /**
   * Deshabilita el botón DICIENDO POR QUÉ (D6). En vez de `disabled` (que no recibe
   * foco ni ratón) pone `aria-disabled`, deja el botón enfocable, expone el motivo como
   * descripción accesible y en un tooltip al foco y al pasar el ratón, y neutraliza el
   * clic, Enter, Espacio y el envío del formulario. Manda sobre `disabled`.
   */
  motivoDeshabilitado?: string;
}

/** Botón base del sistema de diseño. Estados hover/focus/active coherentes. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "default",
    size = "md",
    active = false,
    motivoDeshabilitado,
    disabled,
    onClick,
    onKeyDown,
    className,
    children,
    ...rest
  },
  ref,
) {
  const idMotivo = useId();
  const motivo = motivoDeshabilitado || undefined;
  const conRelleno = active || variant === "primary" || variant === "default";
  return (
    // Siempre dentro del `Tooltip`, con o sin motivo: si el árbol cambiara al aparecer
    // el motivo, React remontaría el botón y el foco se perdería justo cuando el
    // usuario llega al último año con la flecha. Sin contenido, el tooltip no hace nada.
    <Tooltip content={motivo}>
      <button
        ref={ref}
        aria-pressed={active || undefined}
        disabled={motivo ? undefined : disabled}
        className={cn(
          "inline-flex items-center justify-center rounded-md border font-medium",
          "transition-colors cursor-pointer select-none whitespace-nowrap",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
          "disabled:opacity-50 disabled:cursor-not-allowed",
          conRelleno ? CON_MOTIVO : CON_MOTIVO_SIN_RELLENO,
          TAMANOS_BOTON[size],
          active ? ACTIVO : VARIANTS[variant],
          className,
        )}
        {...rest}
        {...propsDeshabilitado(motivo, idMotivo, { onClick, onKeyDown }, rest["aria-describedby"])}
      >
        {children}
        {/* Dentro del botón y `hidden`: no entra en su nombre accesible (sí entraría un
            `sr-only`) ni se lee dos veces en el modo lectura, y `aria-describedby`
            alcanza un nodo oculto. */}
        {motivo && (
          <span id={idMotivo} hidden>
            {motivo}
          </span>
        )}
      </button>
    </Tooltip>
  );
});
