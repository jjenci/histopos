/**
 * Lo que el dominio electoral pone en la ficha de hover del mapa (`InterfazDominio.ficha`): el
 * resumen del resultado de la ubicación (ganador, ventaja sobre el 2º y participación, que es lo
 * que pinta el mapa con el resultado electoral) y, al fijarse, el reparto por partidos, el censo
 * y los escaños en juego. El núcleo (`construirFicha`, `lib/core/tooltip.ts`) lo compone con el
 * dato activo, la comparación, la vigencia y los indicadores sin saber qué es.
 *
 * Pura y sin React: la llama quien pinta el mapa solo cuando lo que se mira es electoral
 * (`INTERFAZ.ficha` con el dominio activo), así que mirando un indicador o sin dato la ficha no
 * cuenta un resultado aunque la fila lo traiga.
 */
import { formatCompareResult } from "@/lib/core/compare";
import type { Fila } from "@/lib/core/fila";
import { formatearValor, type AportacionFicha, type CtxFicha, type FilaFicha } from "@/lib/core/tooltip";
import { t } from "@/lib/i18n";
import { resultadoDe } from "./tipos";

/** Cuántos partidos lista el detalle al fijarse. */
export const MAX_PARTIDOS_FICHA = 5;

/** Las filas electorales de la ficha de `fila`; `null` si no trae el bloque electoral. */
export function fichaElectoral(fila: Fila, ctx: CtxFicha, maxPartidos = MAX_PARTIDOS_FICHA): AportacionFicha | null {
  const r = resultadoDe(fila);
  if (!r) return null;
  const { locale } = ctx;
  const filas: FilaFicha[] = [];
  const extra: FilaFicha[] = [];

  // Ganador y participación son el resumen mínimo de una ubicación con elección cargada.
  const ganador = r.ganador;
  // Un agregado del Senado no tiene votos (no se suman): el ganador es por escaños.
  const sinVotos = !!r.votos_sin_sumar;
  if (ganador && sinVotos) {
    filas.push({
      label: t("nucleo.tooltip.ganador", undefined, locale),
      valor: t("nucleo.tooltip.ganadorEscanos", { sigla: ganador.sigla, count: ganador.escanos }, locale),
      color: ganador.color,
    });
  } else if (ganador) {
    filas.push({
      label: t("nucleo.tooltip.ganador", undefined, locale),
      valor: `${ganador.sigla} · ${formatearValor("porcentaje", ganador.pct, locale)}`,
      color: ganador.color,
      nota: ganador.escanos > 0 ? t("nucleo.tooltip.escanos", { count: ganador.escanos }, locale) : undefined,
    });
    const segundo = r.partidos.find((p) => p.sigla !== ganador.sigla);
    if (segundo) {
      const ventaja = ganador.pct - segundo.pct;
      filas.push({
        label: t("nucleo.tooltip.ventaja", undefined, locale),
        valor: formatearValor("porcentaje", ventaja, locale),
        nota: t(
          "nucleo.tooltip.segundo",
          { sigla: segundo.sigla, valor: formatearValor("porcentaje", segundo.pct, locale) },
          locale,
        ),
      });
    }
  }
  // Sin dato activo lo que se compara es el ganador (el valor del resultado): quién ganó en la
  // B y si cambió. Con un dato, la comparación es la suya y la pone el núcleo.
  const cmp = ctx.comparacion;
  if (cmp && !ctx.dato) {
    filas.push({
      label: t("nucleo.tooltip.ganadorEnB", { etiqueta: cmp.etiquetaB }, locale),
      valor: formatearValor("texto", cmp.valorB, locale),
      nota: cmp.delta ? formatCompareResult(cmp.delta, "texto", undefined, locale) : undefined,
    });
  }
  if (r.participacion) {
    filas.push({
      label: t("nucleo.tooltip.participacion", undefined, locale),
      valor: formatearValor("porcentaje", r.participacion.pct, locale),
    });
  }

  // Al fijarse: el reparto de la ubicación, el censo y los escaños en juego.
  for (const p of r.partidos.slice(0, maxPartidos)) {
    const esc = t("nucleo.tooltip.escanos", { count: p.escanos }, locale);
    const votos = sinVotos
      ? t("nucleo.tooltip.votosNoSumables", undefined, locale)
      : t("nucleo.tooltip.votos", { count: p.votos, votos: formatearValor("entero", p.votos, locale) }, locale);
    extra.push({
      label: p.sigla,
      valor: sinVotos ? esc : formatearValor("porcentaje", p.pct, locale),
      color: p.color,
      nota: p.escanos > 0 ? `${votos} · ${esc}` : votos,
    });
  }
  if (r.participacion) {
    extra.push({
      label: t("nucleo.tooltip.censo", undefined, locale),
      valor: formatearValor("entero", r.participacion.censo, locale),
      nota: t("nucleo.tooltip.votantes", { votantes: formatearValor("entero", r.participacion.votantes, locale) }, locale),
    });
  }
  if (r.escanos_circunscripcion != null) {
    extra.push({
      label: t("nucleo.tooltip.escanosEnJuego", undefined, locale),
      valor: formatearValor("entero", r.escanos_circunscripcion, locale),
    });
  }

  // El aviso de un resultado agregado (CCAA, nación, grupo), si el dato activo no da el suyo.
  return { filas, extra, ...(r.procedencia ? { procedencia: r.procedencia } : {}) };
}
