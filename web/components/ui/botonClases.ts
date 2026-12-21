/**
 * Las clases que comparten `Button` y los enlaces con aspecto de botón. Módulo SIN
 * `"use client"`: un Server Component (la portada) puede llamarlo; `Button.tsx` es cliente y
 * no puede exportar funciones para el servidor.
 */
import { cn } from "./cn";

export type TamanoBoton = "sm" | "md";

export const TAMANOS_BOTON: Record<TamanoBoton, string> = {
  sm: "h-7 px-2 text-xs gap-1",
  md: "h-8 px-3 text-sm gap-1.5",
};

/**
 * Un ENLACE con aspecto de botón (los CTA de la portada): la base y los tonos de `Button`,
 * con el `hover` sin la condición `enabled:` que un `<a>` nunca cumple. Un enlace no se
 * deshabilita, así que no lleva los estados `disabled`/`aria-disabled`.
 */
const VARIANTES_ENLACE: Record<"primary" | "default", string> = {
  primary: "bg-accent text-accent-fg border-accent hover:bg-accent-hover hover:border-accent-hover",
  default: "bg-surface-2 text-fg border-border hover:border-border-strong hover:bg-surface-1",
};

export function claseEnlaceBoton(variant: "primary" | "default" = "default", size: TamanoBoton = "md"): string {
  return cn(
    "inline-flex items-center justify-center rounded-md border font-medium",
    "transition-colors cursor-pointer select-none whitespace-nowrap no-underline",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
    TAMANOS_BOTON[size],
    VARIANTES_ENLACE[variant],
  );
}
