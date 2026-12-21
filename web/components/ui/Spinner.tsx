"use client";

import { Loader2 } from "lucide-react";
import { useT } from "@/lib/i18n/navegacion";
import { cn } from "./cn";

/** Spinner inline coherente. Acompaña a textos de carga. */
export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("h-4 w-4 animate-spin text-fg-subtle", className)} aria-hidden />;
}

/** Fila "cargando…" estándar para cuerpos de panel. */
export function LoadingRow({ label }: { label?: string }) {
  const t = useT();
  return (
    <div className="flex items-center gap-2 p-4 text-xs text-fg-muted" role="status">
      <Spinner />
      <span>{label ?? t("workbench.cargando")}</span>
    </div>
  );
}
