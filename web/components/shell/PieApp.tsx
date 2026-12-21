"use client";

// ─────────────────────────────────────────────────────────────────────────────
// El pie común: quién edita el sitio y los enlaces legales. Lo llevan las páginas con
// scroll propio (Explorador, acceso, legales). El workbench no: es `h-screen` y su
// `BottomBar` ya cita las fuentes; ahí los enlaces van en el menú de la marca. La portada
// tiene el suyo (`PiePortada`), que enlaza aquí.
// Cliente: el idioma y el prefijo de los enlaces salen de `lib/i18n/navegacion`.
// ─────────────────────────────────────────────────────────────────────────────

import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { PAGINAS_LEGALES } from "@/lib/core/identidad";
import { Link, useT } from "@/lib/i18n/navegacion";

/** El año del copyright. Fuera del componente: no es estado ni depende de sus props. */
function anioActual(): number {
  return new Date().getFullYear();
}

export function PieApp({
  titular,
  className,
  extra,
}: {
  /** Quién edita el sitio (`DATAMAPS_TITULAR`); sin él, solo el nombre del producto. */
  titular?: string | null;
  className?: string;
  /** Algo más a la izquierda. */
  extra?: ReactNode;
}) {
  const t = useT();
  const anio = anioActual();
  return (
    <footer
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border bg-surface-1 px-4 py-2 text-xs text-fg-muted",
        className,
      )}
    >
      <span className="min-w-0 truncate">
        {t("pie.copyright", { anio, titular: titular || t("appNav.marca") })}
        {extra}
      </span>
      <nav aria-label={t("pie.legal")} className="flex flex-wrap gap-x-3 gap-y-1">
        {PAGINAS_LEGALES.map((p) => (
          <Link key={p.clave} href={p.ruta} prefetch={false} className="hover:text-fg hover:underline">
            {t(`legal.${p.clave}.titulo`)}
          </Link>
        ))}
      </nav>
    </footer>
  );
}
