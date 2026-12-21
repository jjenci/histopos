import type { ReactNode } from "react";
import { OctagonX, TriangleAlert } from "lucide-react";
import { cn } from "./cn";

/**
 * Un aviso o un error en línea, con su icono: el estado nunca va solo en color
 * (docs/diseno-producto.md §4.1). `role` se pasa tal cual (`note`, `alert` o nada).
 * `compacto` lo baja a la talla mínima (`text-2xs`), para las notas de las tarjetas.
 */
export function Aviso({
  tono,
  role,
  compacto = false,
  className,
  children,
}: {
  tono: "warning" | "danger";
  role?: "note" | "alert";
  compacto?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const Icono = tono === "danger" ? OctagonX : TriangleAlert;
  return (
    <div
      role={role}
      className={cn(
        "flex items-start gap-1.5",
        compacto ? "text-2xs" : "text-xs",
        tono === "danger" ? "text-danger" : "text-warning",
        className,
      )}
    >
      <Icono className={cn("shrink-0 mt-px", compacto ? "h-3 w-3" : "h-3.5 w-3.5")} aria-hidden />
      <span>{children}</span>
    </div>
  );
}
