"use client";

// ─────────────────────────────────────────────────────────────────────────────
// El embudo de fuentes: catalogadas → con adaptador → con series → series.
//
// Es la primera línea de la pantalla porque responde de un golpe a "¿cuánto de
// lo que conocemos sabemos ingerir?". La caída entre etapas se muestra explícita
// (−15, −3) porque el hueco es la información: 22 fuentes catalogadas suena bien
// hasta que ves que solo 4 tienen series.
// ─────────────────────────────────────────────────────────────────────────────

import { ChevronRight } from "lucide-react";
import { StatTile } from "@/components/ui/StatTile";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { formatearNumero } from "@/lib/i18n/formato";
import { compacto, hace } from "@/lib/ingesta/estado";
import type { Embudo, Pulso } from "@/lib/ingesta/tipos";

export type FiltroEmbudo = null | "con_adaptador" | "con_series" | "sin_mapear";

export function EmbudoFuentes({
  embudo,
  pulso,
  generadoEn,
  filtro,
  onFiltro,
}: {
  embudo: Embudo;
  pulso: Pulso;
  generadoEn: string;
  filtro: FiltroEmbudo;
  onFiltro: (f: FiltroEmbudo) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const ahora = new Date(generadoEn);
  const alterna = (f: Exclude<FiltroEmbudo, null>) => () =>
    onFiltro(filtro === f ? null : f);

  return (
    <section className="flex items-stretch gap-2 flex-wrap" aria-label={t("ingestaUi.embudo.etiqueta")}>
      <StatTile
        valor={embudo.catalogadas}
        etiqueta={t("ingestaUi.embudo.catalogadas")}
        activo={filtro === null}
        onClick={() => onFiltro(null)}
        title={t("ingestaUi.embudo.catalogadasAyuda")}
        className="w-28"
      />
      <Caida n={embudo.con_adaptador - embudo.catalogadas} />
      <StatTile
        valor={embudo.con_adaptador}
        etiqueta={t("ingestaUi.embudo.conAdaptador")}
        activo={filtro === "con_adaptador"}
        onClick={alterna("con_adaptador")}
        title={t("ingestaUi.embudo.conAdaptadorAyuda")}
        className="w-28"
      />
      <Caida n={embudo.con_series - embudo.con_adaptador} />
      <StatTile
        valor={embudo.con_series}
        etiqueta={t("ingestaUi.embudo.conSeries")}
        activo={filtro === "con_series"}
        onClick={alterna("con_series")}
        title={t("ingestaUi.embudo.conSeriesAyuda")}
        className="w-28"
      />
      <ChevronRight className="self-center h-4 w-4 text-fg-subtle shrink-0" aria-hidden />
      <StatTile
        valor={compacto(embudo.series_publicadas, locale)}
        etiqueta={t("ingestaUi.embudo.seriesPublicadas")}
        tono="ok"
        title={t("ingestaUi.embudo.seriesPublicadasAyuda", { n: formatearNumero(embudo.series_publicadas, undefined, locale) })}
        className="w-32"
      />

      {embudo.descartadas > 0 && (
        <StatTile
          valor={embudo.descartadas}
          etiqueta={t("ingestaUi.embudo.descartadas")}
          tono="apagado"
          title={t("ingestaUi.embudo.descartadasAyuda")}
          className="w-28"
        />
      )}

      <div className="w-px bg-border mx-1" aria-hidden />

      <StatTile
        valor={hace(pulso.ultima_captura, ahora, locale)}
        etiqueta={t("ingestaUi.embudo.ultimaCaptura")}
        tono="apagado"
        title={pulso.ultima_captura ?? t("ingestaUi.embudo.sinCapturas")}
        className="w-36"
      />
      <StatTile
        valor={pulso.jobs_fallidos_7d}
        etiqueta={t("ingestaUi.embudo.fallidas")}
        tono={pulso.jobs_fallidos_7d > 0 ? "error" : "apagado"}
        className="w-36"
      />
      <StatTile
        valor={pulso.sin_mapear_total}
        etiqueta={t("ingestaUi.embudo.sinMapear")}
        tono={pulso.sin_mapear_total > 0 ? "aviso" : "apagado"}
        activo={filtro === "sin_mapear"}
        onClick={alterna("sin_mapear")}
        title={t("ingestaUi.embudo.sinMapearAyuda")}
        className="w-32"
      />
    </section>
  );
}

/** La pérdida entre dos etapas. Se dibuja en `fg-subtle`: es contexto, no alarma. */
function Caida({ n }: { n: number }) {
  return (
    <div className="self-center flex flex-col items-center px-0.5 shrink-0" aria-hidden>
      <ChevronRight className="h-4 w-4 text-fg-subtle" />
      {n < 0 && <span className="text-2xs text-fg-subtle num">{n}</span>}
    </div>
  );
}
