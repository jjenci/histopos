import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./cn";

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
  className?: string;
  /** Versión compacta para zonas pequeñas (dock vacío). */
  compact?: boolean;
}

/** Estado vacío uniforme: icono + título + pista de qué hacer + acción opcional. */
export function EmptyState({
  icon: Icon,
  title,
  hint,
  action,
  className,
  compact = false,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center select-none",
        compact ? "gap-1.5 p-3" : "gap-2 p-6",
        className,
      )}
    >
      {Icon && (
        <Icon
          className={cn("text-fg-subtle", compact ? "h-5 w-5" : "h-7 w-7")}
          aria-hidden
        />
      )}
      <p className={cn("font-medium text-fg-muted", compact ? "text-xs" : "text-sm")}>{title}</p>
      {hint && <p className="text-xs text-fg-subtle leading-relaxed max-w-[28ch]">{hint}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
