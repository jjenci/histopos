"use client";

import { cn } from "@/components/ui/cn";

export interface LegendItem {
  label: string;
  color: string;
  /** Trazo discontinuo de la serie: la muestra es entonces un tramo de línea. */
  dash?: string;
}

/**
 * Leyenda de gráfico con toggle opcional. Si se pasa `hidden`/`onToggle`, cada
 * entrada alterna la visibilidad de su serie (tachada cuando está oculta). El
 * `onHover` permite resaltar la serie correspondiente en el gráfico.
 */
export default function Legend({
  items,
  hidden,
  onToggle,
  onHover,
}: {
  items: LegendItem[];
  hidden?: Set<number>;
  onToggle?: (i: number) => void;
  onHover?: (i: number | null) => void;
}) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-2xs">
      {items.map((it, i) => {
        const off = hidden?.has(i) ?? false;
        const Comp = onToggle ? "button" : "span";
        return (
          <Comp
            key={i}
            onClick={onToggle ? () => onToggle(i) : undefined}
            onMouseEnter={onHover ? () => onHover(i) : undefined}
            onMouseLeave={onHover ? () => onHover(null) : undefined}
            className={cn(
              "flex items-center gap-1 text-fg-muted transition-colors",
              onToggle && "hover:text-fg cursor-pointer",
              off && "text-fg-subtle line-through",
            )}
            aria-pressed={onToggle ? !off : undefined}
          >
            {it.dash ? (
              <svg
                viewBox="0 0 16 4"
                aria-hidden
                data-dash={it.dash}
                className={cn("inline-block h-1 w-4", off && "opacity-30")}
              >
                <line x1="0" y1="2" x2="16" y2="2" stroke={it.color} strokeWidth="2" strokeDasharray={it.dash} />
              </svg>
            ) : (
              <span
                className={cn("inline-block w-2.5 h-2.5 rounded-full", off && "opacity-30")}
                style={{ background: it.color }}
              />
            )}
            {it.label}
          </Comp>
        );
      })}
    </div>
  );
}
