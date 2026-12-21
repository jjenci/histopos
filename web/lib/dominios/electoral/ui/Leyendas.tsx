"use client";

/**
 * Las piezas de la leyenda de las lentes electorales (`InterfazDominio.leyendas`): lo que enseña
 * la leyenda del mapa cuando lo pinta el resultado electoral. Ganador (los partidos que ganan
 * alguna ubicación), ganador con su ventaja, participación (sus cinco clases) y podio. La leyenda
 * del núcleo (`MapLegend`) las pinta por la lente, sin saber de partidos. Los colores salen de las
 * mismas funciones que los del mapa (`../coloresLente.ts`): no pueden contar otra cosa.
 */
import { useMemo, type ReactNode } from "react";
import { MuestraLeyenda, NotaLeyenda, TituloLeyenda } from "@/components/map/piezasLeyenda";
import type { Fila } from "@/lib/core/fila";
import type { PropsLeyendaLente } from "@/lib/dominios/tipos";
import { useLocale, useT } from "@/lib/i18n/navegacion";
import { conPorcentaje } from "@/lib/i18n/formato";
import { degradadoCss } from "@/lib/map/rampas";
import { useTokensMapa } from "@/lib/map/tokensMapa";
import {
  CORTES_PARTICIPACION,
  INTENSIDAD_MINIMA_GRADUAL,
  colorGradual,
  coloresParticipacion,
  ganadoresDe,
} from "../coloresLente";

/** Los ganadores presentes, o «Sin datos». */
function Ganadores({ filas, muestra }: { filas: readonly Fila[]; muestra: (color: string) => ReactNode }) {
  const t = useT();
  const ganadores = useMemo(() => ganadoresDe(filas), [filas]);
  return (
    <div className="flex flex-wrap gap-x-2.5 gap-y-1 mt-1">
      {ganadores.length === 0 ? (
        <span className="text-fg-subtle">{t("mapa.leyendaMapa.sinDatos")}</span>
      ) : (
        ganadores.map((g) => (
          <span key={g.sigla} className="flex items-center gap-1">
            {muestra(g.color)}
            <span className="text-fg">{g.sigla}</span>
          </span>
        ))
      )}
    </div>
  );
}

/** La lente del ganador: el color de cada partido que gana alguna ubicación. */
function LeyendaGanador({ filas }: PropsLeyendaLente) {
  const t = useT();
  return (
    <div>
      <TituloLeyenda>{t("mapa.leyendaMapa.partidoGanador")}</TituloLeyenda>
      <Ganadores filas={filas} muestra={(color) => <MuestraLeyenda color={color} />} />
    </div>
  );
}

/** Intensidades de la muestra del ganador gradual: de la mínima al color pleno. */
const MUESTRA_GRADUAL = [INTENSIDAD_MINIMA_GRADUAL, 0.4, 0.6, 0.8, 1];

/** El ganador con su ventaja: el color de cada ganador, de apagado (ajustada) a intenso. */
function LeyendaGanadorGradual({ filas }: PropsLeyendaLente) {
  const t = useT();
  const tokens = useTokensMapa();
  return (
    <div>
      <TituloLeyenda>{t("mapa.leyendaMapa.ganadorVentaja")}</TituloLeyenda>
      <Ganadores
        filas={filas}
        muestra={(color) => (
          <span
            className="inline-block h-3 w-6 rounded-xs border border-border-strong shrink-0"
            style={{ background: degradadoCss(MUESTRA_GRADUAL.map((i) => colorGradual(color, i, tokens.fuera))) }}
          />
        )}
      />
      <div className="mt-0.5 text-2xs text-fg-subtle">{t("leyenda.ganadorGradual")}</div>
    </div>
  );
}

/**
 * Participación en sus cinco clases (su clasificación por defecto, `CLASES_PARTICIPACION`: los
 * mismos cortes y colores que el mapa): un tramo por clase y el corte entre cada dos.
 */
function LeyendaParticipacion() {
  const t = useT();
  const locale = useLocale();
  const colores = coloresParticipacion(useTokensMapa().seq);
  const n = colores.length;
  return (
    <div data-testid="leyenda-participacion">
      <TituloLeyenda>{t("leyenda.participacion")}</TituloLeyenda>
      <div className="mt-1 flex h-2 w-full overflow-hidden rounded-full border border-border-strong">
        {colores.map((c) => (
          <span key={c} className="h-full flex-1" style={{ background: c }} />
        ))}
      </div>
      <div className="num relative mt-0.5 h-3.5 text-2xs text-fg-muted">
        {CORTES_PARTICIPACION.map((corte, i) => (
          <span
            key={corte}
            className="absolute -translate-x-1/2"
            style={{ left: `${(((i + 1) * 100) / n).toFixed(2)}%` }}
          >
            {conPorcentaje(String(Math.round(corte * 100)), locale)}
          </span>
        ))}
      </div>
    </div>
  );
}

/** El podio: qué puesto pinta. */
function LeyendaPodio({ lente }: PropsLeyendaLente) {
  const t = useT();
  if (lente.kind !== "podio") return null;
  return <NotaLeyenda swatch="none" label={t("mapa.leyendaMapa.podio", { puesto: lente.rank })} />;
}

/** Las piezas de la leyenda, por `kind` de lente. */
export const LEYENDAS_ELECTORALES = {
  ganador: LeyendaGanador,
  "ganador-gradual": LeyendaGanadorGradual,
  participacion: LeyendaParticipacion,
  podio: LeyendaPodio,
} as const;
