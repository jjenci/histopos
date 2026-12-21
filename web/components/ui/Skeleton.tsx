"use client";

import { useT } from "@/lib/i18n/navegacion";
import { cn } from "./cn";

/** Bloque de carga con pulso. Para placeholders de listas/tablas. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded bg-surface-2", className)} aria-hidden />;
}

/** N filas de skeleton, para cuerpos de panel mientras cargan. */
export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-2 p-3" role="status" aria-label={t("workbench.cargandoCorto")}>
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-5 w-full" />
      ))}
    </div>
  );
}
