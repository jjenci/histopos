"use client";

// La traza de una fórmula en una ubicación: «1.600.000 / 48.000 = 33,33», el valor de
// cada operando con su unidad, su periodo y la fuente que lo sirvió, los avisos
// (unidades, periodos distintos) y la licencia heredada. La calcula `trazarFormula`;
// esto solo la enseña (Inspector; el hover usa su versión compacta, `trazaParaFicha`).

import { Badge } from "@/components/ui/Badge";
import { formatearNumero, type TrazaFormula as Traza } from "@/lib/core/formula";
import { marcasLicencia } from "@/lib/core/licencias";
import { etiquetaUnidad } from "@/lib/i18n/catalogo";
import { useLocale, useT } from "@/lib/i18n/navegacion";

export default function TrazaFormula({ traza, className }: { traza: Traza; className?: string }) {
  const t = useT();
  const locale = useLocale();
  const marcas = traza.licencia ? marcasLicencia(traza.licencia, locale) : [];
  return (
    <div className={`text-2xs text-fg-muted space-y-1 ${className ?? ""}`} data-testid="traza-formula">
      <div className="font-mono text-fg num">{traza.texto}</div>
      <ul className="space-y-0.5">
        {traza.operandos.map((o) => (
          <li key={o.clave} className="flex items-baseline justify-between gap-2">
            <span className="min-w-0 truncate" title={o.etiqueta}>
              {o.etiqueta}
              {o.editado && (
                <Badge tono="aviso" className="ml-1">{t("analisis.traza.editado")}</Badge>
              )}
            </span>
            <span className="shrink-0 num text-right">
              <span className="text-fg">{formatearNumero(o.valor, locale)}</span>
              {o.unidad && <span> {etiquetaUnidad(o.unidad, locale)}</span>}
              <span className="block text-2xs text-fg-subtle">
                {[o.periodo ? (o.fijo ? t("analisis.traza.periodoFijo", { periodo: o.periodo }) : o.periodo) : null, o.fuente]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {traza.avisos.map((a) => (
        <p key={a} className="text-warning leading-snug">{a}</p>
      ))}
      {traza.bloqueada && (
        <p className="text-danger leading-snug">{t("analisis.traza.bloqueada")}</p>
      )}
      {traza.copyleft && (
        <p className="leading-snug">{t("analisis.traza.copyleft", { marcas: marcas.join(" · ") || "SA" })}</p>
      )}
    </div>
  );
}
