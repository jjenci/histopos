"use client";

// Lo que comparten el panel Escenarios (`EscenariosPanel`) y lo que los dominios pintan en él
// (con una elección, las transformaciones globales y las reglas de reparto,
// `lib/dominios/electoral/ui/EscenariosElectoral.tsx`, y las filas del diff,
// `CambiosElectorales.tsx`): el resumen de un escenario, las filas del diff, los botones de
// icono y las clases de las filas. Aparte del panel para que el dominio no lo importe (el panel
// importa la interfaz de los dominios, que importa al dominio).

import type { ReactNode } from "react";
import { datosEditadosDe } from "@/lib/core/diff";
import type { VersionEscenario } from "@/lib/core/escenario";
import { catalogo } from "@/lib/core/medida";
import type { TFn } from "@/lib/i18n/navegacion";

/** La negrita de los textos de ayuda del panel. */
export const NEGRITA = { b: (s: string) => <b className="text-fg-muted">{s}</b> };

/**
 * Lo que cambia un escenario, en una línea («swing en 2 · datos en 3 ubicaciones»): lo que
 * cambian las operaciones de cada dominio (`OperacionesEscenario.resumen`) y las ediciones de
 * indicadores.
 */
export function editsSummary(v: VersionEscenario, t: TFn): string {
  const parts = catalogo()
    .operacionesEscenario()
    .flatMap((o) => o.resumen?.(v) ?? [])
    .map((p) => t(p.clave, p.params));
  const datos = datosEditadosDe(v.indicadores).reduce((n, d) => n + d.unidades, 0);
  if (datos > 0) parts.push(t("paneles.escenarios.resumen.datos", { n: datos }));
  return parts.length > 0 ? parts.join(" · ") : t("paneles.escenarios.resumen.sinCambios");
}

/** Una fila del diff de un escenario: qué cambió y sus piezas. */
export function DiffRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className="flex gap-1.5">
      <span className="shrink-0 w-[92px] text-fg-subtle">{label}</span>
      <span className="flex flex-wrap gap-1 min-w-0">{children}</span>
    </li>
  );
}

/** Una pieza de una fila del diff. */
export function Chip({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <span
      title={title}
      className="inline-block rounded border border-border bg-surface-2 px-1.5 py-0.5 text-2xs font-medium text-fg"
    >
      {children}
    </span>
  );
}

export function IconBtn({
  icon,
  title,
  onClick,
  danger = false,
}: {
  icon: ReactNode;
  title: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`shrink-0 inline-flex items-center justify-center h-6 w-6 rounded-md text-fg-subtle transition-colors ${
        danger ? "hover:text-danger hover:bg-danger-soft" : "hover:text-fg hover:bg-surface-2"
      }`}
    >
      {icon}
    </button>
  );
}

// Lo pulsado (el escenario activo o en edición, la global aplicada) va en acento, como el
// rail y las consultas abiertas (PR 24); lo demás, sobre superficie.
export const SEGMENTO_ACTIVO = "bg-accent text-accent-fg border-accent";
export const SEGMENTO_INACTIVO = "bg-surface-1 text-fg-muted border-control hover:bg-surface-2 hover:text-fg";

/** Fila seleccionable del árbol (y las de acción «+ Nueva …», con borde discontinuo). */
export function rowBtn(active: boolean): string {
  const base =
    "text-left text-xs rounded px-2 py-1.5 border transition-colors disabled:opacity-40";
  return `${base} ${active ? SEGMENTO_ACTIVO : SEGMENTO_INACTIVO}`;
}
