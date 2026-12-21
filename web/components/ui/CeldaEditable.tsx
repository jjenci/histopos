"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Un número que se puede editar en sitio. Nació en el Inspector (`ValorEditable`) y
// ahora lo comparten Inspector (clic), Tabla y rejilla temporal (doble clic): un solo
// gesto de edición en toda la app, con el mismo commit (Enter o salir), la misma
// escritura del número (la del idioma) y la misma marca de procedencia.
// ─────────────────────────────────────────────────────────────────────────────

import { useRef, useState, type ReactNode } from "react";
import type { Origen } from "@/lib/core/types";
import { formatearNumero, parsearNumero } from "@/lib/i18n/formato";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import type { Locale } from "@/lib/i18n";

export { parsearNumero };

/** Marca de procedencia: el punto de cada campo y el de la banda «Vista simulada» del
 *  Inspector, con la paleta categórica del tema (§4.2) y su nombre siempre al lado o en el
 *  `title`. `real` solo se pinta en la banda (neutro): en un campo, lo normal no necesita
 *  señal. */
export const ORIGEN_DOT: Record<Origen, string> = {
  real: "bg-fg-subtle",
  transformado: "bg-cat-4",
  edit: "bg-cat-5",
  derivada: "bg-cat-7",
};

/** El punto de color que dice de dónde sale un valor (nada si es real). */
export function PuntoOrigen({ origen, title }: { origen: Origen; title?: string }) {
  const t = useT();
  if (origen === "real") return null;
  return (
    <span
      className={`inline-block w-1.5 h-1.5 rounded-full shrink-0 ${ORIGEN_DOT[origen]}`}
      title={title ?? t(origen === "derivada" ? "workbench.celda.valorRecalculado" : "workbench.celda.valorEditado")}
      data-origen={origen}
    />
  );
}

export interface CeldaEditableProps {
  /** Valor crudo, para poblar el input; `null` = sin dato (se puede escribir uno). */
  valor: number | null;
  onCommit: (v: number) => void;
  /** Lo que se ve mientras no se edita (el valor formateado). */
  children: ReactNode;
  /** Nombre del campo, para el `aria-label` («Editar PIB»). */
  campo: string;
  title?: string;
  /** Gesto que abre el input. `click` en el Inspector; `dblclick` en tablas, donde el clic simple ya enfoca la fila. */
  disparo?: "click" | "dblclick";
  /** Si viene, la celda NO se edita y el motivo se enseña en el tooltip con un candado. */
  bloqueado?: string;
  /**
   * El campo es un PORCENTAJE: `valor` es la fracción (0,662) pero lo que se ve es
   * «66,2 %», así que se edita en esa unidad y se confirma la fracción. Lo dice el
   * llamante con el tipo de la métrica; no se adivina por la magnitud del número
   * (un 0,5 puede ser medio punto o la mitad).
   */
  porcentaje?: boolean;
  className?: string;
}

/** El texto con el que se abre el input: lo que se ve, sin la unidad. */
function textoInicial(valor: number | null, porcentaje: boolean, locale: Locale): string {
  if (valor === null) return "";
  // Un decimal, como `formatMetricValue`; el redondeo quita además el ruido binario
  // de multiplicar por 100 (0,7 × 100 = 70,00000000000001).
  const v = porcentaje ? Number((valor * 100).toFixed(1)) : valor;
  // Con el decimal del idioma y sin miles, como se va a leer: así el separador de miles, si
  // alguien lo escribe, es siempre de miles (`parsearNumero`).
  return formatearNumero(v, { useGrouping: false, maximumFractionDigits: 20 }, locale);
}

export function CeldaEditable({
  valor,
  onCommit,
  children,
  campo,
  title,
  disparo = "click",
  bloqueado,
  porcentaje = false,
  className = "",
}: CeldaEditableProps) {
  const t = useT();
  const locale = useLocale();
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState("");
  // El `onCommit` de cuando se ABRIÓ la celda. El llamante lo recrea en cada render
  // contra lo que tenga en foco (el Inspector sigue al ratón): sin esto, escribir el
  // censo de Madrid y pasar el ratón por Toledo antes de salir lo guardaba en Toledo.
  const commitAlAbrir = useRef(onCommit);
  // El texto con el que se abrió. Un porcentaje se abre redondeado a lo que se ve
  // (0,66234 → «66,2»): salir sin tocarlo no debe guardar ese redondeo como edición.
  const textoAlAbrir = useRef("");

  if (bloqueado) {
    return (
      <span
        className={`text-right num text-fg ${className}`}
        title={[title, t("workbench.celda.noEditable", { motivo: bloqueado })].filter(Boolean).join(" · ")}
        aria-label={t("workbench.celda.campoNoEditable", { campo })}
      >
        {children}
        <span aria-hidden className="ml-1 text-2xs text-fg-subtle/60">🔒</span>
      </span>
    );
  }

  if (!editando) {
    const abrir = () => {
      const inicial = textoInicial(valor, porcentaje, locale);
      setTexto(inicial);
      textoAlAbrir.current = inicial;
      commitAlAbrir.current = onCommit;
      setEditando(true);
    };
    const pista = t(disparo === "dblclick" ? "workbench.celda.dobleClic" : "workbench.celda.clic");
    return (
      <button
        type="button"
        onClick={disparo === "click" ? abrir : undefined}
        onDoubleClick={disparo === "dblclick" ? abrir : undefined}
        title={title ? `${title} · ${pista}` : pista[0].toUpperCase() + pista.slice(1)}
        aria-label={t("workbench.celda.editar", { campo })}
        className={`text-right num text-fg hover:text-accent hover:underline underline-offset-2 decoration-dotted ${className}`}
      >
        {children}
      </button>
    );
  }

  const commit = () => {
    const escrito = parsearNumero(texto, locale);
    setEditando(false);
    if (escrito === null || texto === textoAlAbrir.current) return;
    // Se escribió en la unidad que se ve; `toPrecision` evita guardar 0,5509999999999999.
    const v = porcentaje ? Number((escrito / 100).toPrecision(15)) : escrito;
    if (v !== valor) commitAlAbrir.current(v);
  };

  return (
    <input
      autoFocus
      inputMode="decimal"
      value={texto}
      aria-label={t("workbench.celda.nuevoValor", { campo })}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
        if (e.key === "Escape") setEditando(false);
      }}
      // El doble clic que abrió la celda no debe llegar a la fila (que seleccionaría).
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      className={`w-24 text-right num bg-surface-2 border border-accent rounded px-1 py-0.5 text-xs text-fg ${className}`}
    />
  );
}
