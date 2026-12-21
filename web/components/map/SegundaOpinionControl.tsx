"use client";

import { useId } from "react";
import { segundaOpinionValida } from "@/lib/core/cartografia";
import { useCartografias } from "@/lib/query/useCartografias";
import { useFuentesFronteras } from "@/lib/query/useFuentesFronteras";
import { useAppStore } from "@/lib/store";
import { useT } from "@/lib/i18n/navegacion";

/**
 * Elegir otra fuente histórica para dibujarla encima en punteado: dos fuentes rara vez dicen
 * lo mismo de un año, y verlas superpuestas enseña en qué discrepan mejor que alternarlas.
 *
 * Solo existe con un mapa histórico y si hay otra fuente histórica que ofrecer. Las no
 * comerciales con el flag apagado no están en el catálogo, así que tampoco salen aquí.
 */
export function SegundaOpinionControl({ className }: { className?: string }) {
  const t = useT();
  const id = useId();
  const { fuentes, activa } = useFuentesFronteras();
  const segunda = useAppStore((s) => s.segundaOpinion);
  const setSegunda = useAppStore((s) => s.setSegundaOpinion);
  const { cartografiaDe } = useCartografias();

  // Por las capacidades de las cartografías: las que el contrato da por segunda opinión de la activa.
  const principal = cartografiaDe(activa);
  if (principal?.conFecha !== true) return null;
  const otras = fuentes.filter((f) => segundaOpinionValida(principal, cartografiaDe(f.sourceId)));
  if (otras.length === 0) return null;

  return (
    <div className={className} data-testid="segunda-opinion" title={t("fronterasHist.segunda.ayuda")}>
      <label htmlFor={id} className="block text-2xs uppercase tracking-wide text-fg-subtle">
        {t("fronterasHist.segunda.titulo")}
      </label>
      <select
        id={id}
        value={segunda ?? ""}
        onChange={(e) => setSegunda(e.target.value || null)}
        className="mt-0.5 w-full rounded-md border border-border-strong bg-surface-1 px-1.5 py-1 text-xs text-fg"
      >
        <option value="">{t("fronterasHist.segunda.ninguna")}</option>
        {otras.map((f) => (
          <option key={f.sourceId} value={f.sourceId}>
            {f.nombre}
          </option>
        ))}
      </select>
    </div>
  );
}
