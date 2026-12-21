"use client";

import { useAppStore } from "@/lib/store";
import { useT } from "@/lib/i18n/navegacion";

// Como en Consultas (PR 24): el modo pulsado va en acento lleno; el otro, sobre superficie.
const SEGMENTO_ACTIVO = "bg-accent text-accent-fg";
const SEGMENTO_INACTIVO = "bg-surface-1 text-fg-muted hover:bg-surface-2 hover:text-fg";

/**
 * Lo que el dominio electoral pone en el hueco de Grupos (`huecos.grupos`, UI-39) mirando una
 * elección: cómo se reparten los ESCAÑOS de un grupo de ubicaciones (§10.3), la suma de los de
 * cada una o un distrito único con sus votos. Vive en el store (`grupoReparto`): la ficha que
 * obedece al conmutador se pinta en el Inspector. Un grupo de ubicaciones es general; repartir
 * escaños entre ellas, no: con el PIB en el mapa no sale.
 */
export default function RepartoGrupos() {
  const t = useT();
  const grupoReparto = useAppStore((s) => s.grupoReparto);
  const setGrupoReparto = useAppStore((s) => s.setGrupoReparto);
  return (
    <div className="shrink-0 px-3 py-1.5 border-b border-border flex items-center gap-2 flex-wrap text-2xs">
      <span className="text-fg-subtle uppercase tracking-wide font-semibold shrink-0">{t("paneles.grupos.escanos")}</span>
      <div className="inline-flex rounded-full border border-control overflow-hidden shrink-0">
        {([["suma", t("paneles.grupos.suma")], ["distrito_unico", t("paneles.grupos.distritoUnico")]] as const).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setGrupoReparto(k)}
            aria-pressed={grupoReparto === k}
            className={`px-2 py-0.5 whitespace-nowrap transition-colors ${
              grupoReparto === k ? SEGMENTO_ACTIVO : SEGMENTO_INACTIVO
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {/* La pista ocupa su propia línea: el sidebar es estrecho y, en la misma fila,
          aplastaba el conmutador hasta recortar «Distrito único». */}
      <span className="basis-full text-fg-subtle leading-tight">
        {grupoReparto === "distrito_unico"
          ? t("paneles.grupos.pistaDistrito")
          : t("paneles.grupos.pistaSuma")}
      </span>
    </div>
  );
}
