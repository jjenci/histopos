"use client";

// ─────────────────────────────────────────────────────────────────────────────
// La cabecera común de Explorador, Ingesta y Administración (§3.3, §6.10, §6.11):
// `AppNav · título · subnavegación (pestañas como enlaces) · acciones`. Sustituye a
// las cabeceras hechas a mano de cada app, con sus «← Mapa» y «Administración →»: la
// marca-menú ya lleva a las cuatro apps.
// ─────────────────────────────────────────────────────────────────────────────

import { Link } from "@/lib/i18n/navegacion";
import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { AppNav } from "./AppNav";

export interface SeccionCabecera {
  /** Identifica la pestaña (clave de React). */
  clave: string;
  etiqueta: string;
  /** La pestaña de la página que se está viendo: lleva `aria-current="page"`. */
  activa: boolean;
  /** Ruta real (lo normal). */
  href?: string;
  /** Pestaña de estado local, sin ruta (Administración, hasta que tenga rutas reales). */
  alPulsar?: () => void;
  /** Ayuda al pasar el ratón. */
  title?: string;
}

/** La subnavegación: enlaces (o pestañas de estado) con `aria-current` en la activa. */
export function SubNav({
  secciones,
  etiqueta,
  className,
}: {
  secciones: readonly SeccionCabecera[];
  /** Nombre accesible del `<nav>`: hay más de uno en la página. */
  etiqueta: string;
  className?: string;
}) {
  return (
    <nav aria-label={etiqueta} className={cn("flex min-w-0 items-center gap-1 overflow-x-auto", className)}>
      {secciones.map((s) => {
        const clase = cn(
          "shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-sm outline-none focus-visible:foco",
          s.activa ? "bg-accent text-accent-fg" : "text-fg-muted hover:bg-surface-2 hover:text-fg",
        );
        const actual = s.activa ? ("page" as const) : undefined;
        return s.href !== undefined ? (
          <Link key={s.clave} href={s.href} title={s.title} aria-current={actual} className={clase}>
            {s.etiqueta}
          </Link>
        ) : (
          <button key={s.clave} type="button" onClick={s.alPulsar} title={s.title} aria-current={actual} className={clase}>
            {s.etiqueta}
          </button>
        );
      })}
    </nav>
  );
}

export interface CabeceraAppProps {
  titulo: string;
  /**
   * El título es el `<h1>` de la página (por defecto). Donde la página ya tiene el suyo (la
   * ficha de un agente del Explorador), baja a un párrafo: un solo h1 por página.
   */
  tituloComoEncabezado?: boolean;
  /** Pestañas de la app. */
  secciones?: readonly SeccionCabecera[];
  /** Nombre accesible del `<nav>` de las pestañas. */
  etiquetaSecciones?: string;
  /** Subnavegación hecha a medida (p. ej. dentro de un `Suspense`); en lugar de `secciones`. */
  subnav?: ReactNode;
  /** Acciones de la app, a la derecha. */
  acciones?: ReactNode;
}

export function CabeceraApp({
  titulo,
  tituloComoEncabezado = true,
  secciones,
  etiquetaSecciones,
  subnav,
  acciones,
}: CabeceraAppProps) {
  const Titulo = tituloComoEncabezado ? "h1" : "p";
  return (
    <header className="flex min-h-12 shrink-0 items-center gap-3 border-b border-border bg-surface-1 px-3 py-1.5">
      <AppNav />
      <span aria-hidden className="h-5 w-px shrink-0 bg-border" />
      <Titulo className="shrink-0 text-base font-semibold text-fg">{titulo}</Titulo>
      {secciones ? (
        <SubNav secciones={secciones} etiqueta={etiquetaSecciones ?? titulo} className="flex-1" />
      ) : (
        subnav
      )}
      {acciones && <div className="ml-auto flex shrink-0 items-center gap-1.5">{acciones}</div>}
    </header>
  );
}
