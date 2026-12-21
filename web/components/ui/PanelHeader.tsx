import type { ReactNode } from "react";
import { cn } from "./cn";

interface PanelHeaderProps {
  title: ReactNode;
  /** Acciones a la derecha (botones, selectores). */
  actions?: ReactNode;
  className?: string;
}

/** Cabecera de panel consistente: título a la izquierda, acciones a la derecha. */
export function PanelHeader({ title, actions, className }: PanelHeaderProps) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-2 px-3 h-9 shrink-0",
        "border-b border-border bg-surface-1",
        className,
      )}
    >
      <h2 className="text-xs font-semibold uppercase tracking-wide text-fg-muted truncate">
        {title}
      </h2>
      {actions && <div className="flex items-center gap-1 shrink-0">{actions}</div>}
    </div>
  );
}
