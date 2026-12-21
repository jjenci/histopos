"use client";

import type { ReactNode } from "react";
import { cn } from "./cn";

/**
 * Cifra grande + etiqueta pequeña. La unidad mínima del "de un vistazo": el ojo
 * lee el número, y solo si algo llama la atención baja a la etiqueta.
 */
export function StatTile({
  valor,
  etiqueta,
  nota,
  tono = "fg",
  activo = false,
  onClick,
  title,
  className,
}: {
  valor: ReactNode;
  etiqueta: string;
  nota?: ReactNode;
  tono?: "fg" | "ok" | "aviso" | "error" | "acento" | "apagado";
  activo?: boolean;
  onClick?: () => void;
  title?: string;
  className?: string;
}) {
  const TONOS = {
    fg: "text-fg",
    ok: "text-success",
    aviso: "text-warning",
    error: "text-danger",
    acento: "text-accent",
    apagado: "text-fg-subtle",
  } as const;

  const interactivo = Boolean(onClick);
  const Elemento = interactivo ? "button" : "div";

  return (
    <Elemento
      type={interactivo ? "button" : undefined}
      onClick={onClick}
      title={title}
      aria-pressed={interactivo ? activo : undefined}
      className={cn(
        "flex flex-col items-start justify-center rounded-md border px-3 py-2 text-left min-w-0",
        activo ? "border-accent bg-accent-soft/40" : "border-border bg-surface-1",
        interactivo && "cursor-pointer transition-colors hover:border-border-strong",
        interactivo &&
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
        className,
      )}
    >
      <span className={cn("text-xl font-semibold leading-tight num", TONOS[tono])}>
        {valor}
      </span>
      <span className="text-2xs text-fg-muted leading-tight truncate max-w-full">
        {etiqueta}
      </span>
      {nota && <span className="text-2xs text-fg-subtle leading-tight">{nota}</span>}
    </Elemento>
  );
}
