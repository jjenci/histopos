// ─────────────────────────────────────────────────────────────────────────────
// LOS ESCAÑOS PUBLICADOS de una elección de fuera (tarea 12).
//
// Sin regla de reparto modelada para la jurisdicción no se reparte nada: el hemiciclo
// suma lo que la fuente publica por circunscripción, y dice cuánto cubre de la cámara
// («276 de 630»). Inventar los que faltan —los de lista alemanes, que la fuente cargada
// no trae— sería poner una fórmula donde no la hay.
//
// La elección son TODAS sus vueltas y todos sus tiers: Francia reparte sus 577 escaños
// entre la primera vuelta (los elegidos con mayoría) y la segunda; Italia, entre los
// uninominali y los plurinominali. Las circunscripciones que AGRUPAN a otras del mismo
// tier (un Land en el tier 2 alemán) no se suman: sus escaños, si los hubiera, estarían
// ya en las de dentro o serían otros, y contarlos dos veces es peor que no contarlos.
// ─────────────────────────────────────────────────────────────────────────────

import type { Eleccion } from "@/lib/types";
import { t, type Locale } from "@/lib/i18n";
import { resultadoDe, type ResultadoAmbito } from "@/lib/dominios/electoral/tipos";

export interface EscanoPartido {
  sigla: string;
  color: string;
  escanos: number;
}

export interface EscanosPublicados {
  /** Por partido, de más a menos escaños (solo los que tienen alguno). */
  porPartido: EscanoPartido[];
  /** Escaños publicados en total. */
  total: number;
  /** Los de la cámara (`escanos_totales`), si se saben. */
  esperados: number | null;
  /** ¿Cubre lo publicado la cámara entera? */
  completo: boolean;
}

/**
 * Suma los escaños publicados de varias listas de circunscripciones (una por vuelta y
 * tier). Un partido sin escaños no sale. Las que agrupan a otras (los Länder del tier 2 alemán)
 * no llegan: no son circunscripciones de la vista (`/api/results`, fase 3, C13).
 */
export function escanosPublicados(
  listas: ReadonlyArray<readonly ResultadoAmbito[]>,
  esperados: number | null | undefined,
): EscanosPublicados {
  const por = new Map<string, EscanoPartido>();
  for (const lista of listas) {
    for (const it of lista) {
      for (const p of resultadoDe(it)?.partidos ?? []) {
        if (!(p.escanos > 0)) continue;
        const ya = por.get(p.sigla);
        if (ya) ya.escanos += p.escanos;
        else por.set(p.sigla, { sigla: p.sigla, color: p.color, escanos: p.escanos });
      }
    }
  }
  const porPartido = [...por.values()].sort((a, b) => b.escanos - a.escanos || a.sigla.localeCompare(b.sigla));
  const total = porPartido.reduce((s, p) => s + p.escanos, 0);
  const esp = esperados != null && esperados > 0 ? esperados : null;
  return { porPartido, total, esperados: esp, completo: esp !== null && total === esp };
}

/**
 * La cobertura dicha para el usuario: «577 de 577» o, si falta, «276 de 630» con el
 * porqué que se conoce. `null` si no hay nada que decir (sin escaños publicados).
 */
export function textoCobertura(
  ep: EscanosPublicados,
  e: Pick<Eleccion, "sistema" | "jurisdiccion_id"> | null | undefined,
  locale: Locale = "es",
): string | null {
  if (ep.total === 0 && ep.esperados === null) return null;
  const { total, esperados } = ep;
  if (esperados === null) return t("nucleo.escanos.publicados", { total }, locale);
  if (ep.completo) return t("nucleo.escanos.completo", { total, esperados }, locale);
  return t(
    e?.sistema === "mmp" || e?.jurisdiccion_id === "DE-BT"
      ? "nucleo.escanos.faltanDirectos"
      : "nucleo.escanos.faltanOtros",
    { total, esperados },
    locale,
  );
}

/** El pleno de UNA circunscripción (un ayuntamiento en las municipales). */
export interface EscanosCircunscripcion extends EscanosPublicados {
  codigo: string;
  nombre: string;
}

/**
 * Los escaños publicados de una sola circunscripción, buscada por su código en las
 * listas de la elección: el pleno de un ayuntamiento. Los esperados son su magnitud
 * legal (`escanos_circunscripcion`), así que un pleno con vacantes dice «19 de 21».
 * `null` si el código no está.
 */
export function escanosDeCircunscripcion(
  listas: ReadonlyArray<readonly ResultadoAmbito[]>,
  codigo: string,
): EscanosCircunscripcion | null {
  for (const lista of listas) {
    const it = lista.find((x) => x.clave === codigo);
    if (!it) continue;
    return { ...escanosPublicados([[it]], resultadoDe(it)?.escanos_circunscripcion ?? null), codigo, nombre: it.nombre };
  }
  return null;
}

/** La cobertura de un pleno: «21 de 21 concejales», o «19 de 21» con el porqué. */
export function textoPleno(ep: EscanosPublicados, locale: Locale = "es"): string {
  const { total, esperados } = ep;
  if (esperados === null) return t("nucleo.escanos.plenoPublicados", { total }, locale);
  if (ep.completo) return t("nucleo.escanos.plenoCompleto", { total, esperados }, locale);
  return t("nucleo.escanos.plenoVacantes", { total, esperados }, locale);
}

/** La mayoría absoluta de una cámara de `total` escaños. */
export function mayoriaAbsoluta(total: number): number {
  return Math.floor(total / 2) + 1;
}
