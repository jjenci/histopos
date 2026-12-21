"use client";

import { forwardRef, type SelectHTMLAttributes } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "./cn";

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  /** Variante "bare": sin caja, para barras densas (TopBar). */
  bare?: boolean;
}

/** `<select>` nativo estilado con tokens + chevron. `bare` para barras densas. */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { bare = false, className, children, ...rest },
  ref,
) {
  return (
    <span className="relative inline-flex items-center">
      <select
        ref={ref}
        className={cn(
          "appearance-none cursor-pointer text-xs text-fg focus:outline-none",
          "focus-visible:ring-2 focus-visible:ring-accent/60 rounded",
          bare
            ? "bg-transparent border-none pr-4 font-medium"
            : "h-7 pl-2 pr-6 rounded-md border border-border bg-surface-2 hover:border-border-strong",
          className,
        )}
        {...rest}
      >
        {children}
      </select>
      <ChevronDown
        className={cn(
          "pointer-events-none absolute text-fg-subtle",
          bare ? "right-0 h-3 w-3" : "right-1.5 h-3.5 w-3.5",
        )}
      />
    </span>
  );
});
