// Insignia compacta para marcar un valor o un estado junto a su contenido.
//
// Solo tokens semánticos (`--warning`, `--accent`…): nunca colores crudos, para
// que funcione en claro y oscuro sin pares `dark:`.

import type { ReactNode } from "react";
import { cn } from "./cn";

export type BadgeTono = "neutro" | "ok" | "aviso" | "error" | "acento" | "apagado";

const TONOS: Record<BadgeTono, string> = {
  neutro: "bg-surface-2 text-fg-muted border-border",
  ok: "bg-success/10 text-success border-success/30",
  aviso: "bg-warning/10 text-warning border-warning/30",
  error: "bg-danger/10 text-danger border-danger/30",
  acento: "bg-accent-soft text-accent border-accent/30",
  // Para lo que se cuenta pero no reclama nada: las series filtradas (fuera de
  // alcance a propósito), las fuentes retiradas. Existe como tono propio para
  // que nadie caiga en la tentación de usar `aviso` "porque se vea": hay un test
  // que comprueba que las filtradas nunca se pintan como aviso ni como error.
  apagado: "bg-transparent text-fg-subtle border-transparent",
};

export function Badge({
  tono = "neutro",
  className,
  title,
  children,
}: {
  tono?: BadgeTono;
  className?: string;
  title?: string;
  children: ReactNode;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex items-center rounded border px-1.5 py-0.5 text-2xs font-medium leading-none whitespace-nowrap",
        TONOS[tono],
        className,
      )}
    >
      {children}
    </span>
  );
}
