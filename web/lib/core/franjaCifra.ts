// ─────────────────────────────────────────────────────────────────────────────
// La franja de la cifra principal del Inspector (§6.4), en lo que tiene de cálculo:
// el puesto de la ubicación entre las del mapa, el paso de la rampa en que cae y la Δ
// frente a otro periodo. Puro: lo pinta `components/panels/inspector/FranjaCifra.tsx`.
// ─────────────────────────────────────────────────────────────────────────────

import { formatDelta } from "./compare";
import type { MetricEscala, MetricTipo } from "./metrics";
import { t, type Locale } from "@/lib/i18n";
import { formatearNumero } from "@/lib/i18n/formato";
import {
  dominioDivergente,
  dominioRobusto,
  posicionDivergente,
  posicionEnDominio,
} from "@/lib/map/rampas";

/**
 * Puesto de `valor` entre `valores` (que lo incluyen), de mayor a menor: 1 es el mayor y
 * los empates comparten puesto. `null` con menos de dos valores: un puesto «1.º de 1» no
 * dice nada.
 */
export function puestoDe(
  valor: number,
  valores: readonly number[],
): { posicion: number; total: number } | null {
  if (!Number.isFinite(valor)) return null;
  const finitos = valores.filter((v) => Number.isFinite(v));
  if (finitos.length < 2) return null;
  return { posicion: finitos.filter((v) => v > valor).length + 1, total: finitos.length };
}

/**
 * En qué paso (0 … `n` − 1) de una rampa de `n` pasos cae `valor`, con la misma escala que
 * la coropleta (`computeGradientColors`): la robusta p2–p98 de los valores o, en un Δ, la
 * divergente centrada en 0. Fuera de la escala, el paso del extremo.
 */
export function pasoEnRampa(
  valor: number,
  valores: readonly number[],
  escala: MetricEscala,
  n: number,
): number | null {
  if (!(n > 0) || !Number.isFinite(valor)) return null;
  let pos: number;
  if (escala === "divergente") {
    const d = dominioDivergente(valores);
    if (!d) return null;
    pos = posicionDivergente(valor, d);
  } else {
    const d = dominioRobusto(valores);
    if (!d) return null;
    pos = posicionEnDominio(valor, [d.min, d.max]);
  }
  return Math.min(n - 1, Math.floor(pos * n));
}

/** Una Δ lista para leer: el sentido (que también lleva la flecha) y la cifra con signo. */
export interface Delta {
  sentido: "sube" | "baja" | "igual";
  /** «+2,1 %», «−0,4 pp», «+1.234»; vacía si no hay cambio. */
  cifra: string;
}

/**
 * La Δ de `a` frente a la referencia `b`. Con magnitudes, relativa («+2,1 %»), como la de
 * las otras fuentes en la ficha del mapa (`textoAlternativa`); con un porcentaje, en
 * puntos («+1,2 pp»), y con una referencia nula, absoluta (`formatDelta`): un «% de cero»
 * no existe.
 */
export function deltaDe(a: number, b: number, tipo: MetricTipo, locale: Locale = "es"): Delta | null {
  if (tipo === "texto" || tipo === "categoria" || !Number.isFinite(a) || !Number.isFinite(b)) return null;
  const diff = a - b;
  if (diff === 0) return { sentido: "igual", cifra: "" };
  const sentido = diff > 0 ? "sube" : "baja";
  if (tipo === "porcentaje" || b === 0) return { sentido, cifra: formatDelta(diff, tipo, locale) };
  const rel = (Math.abs(diff) / Math.abs(b)) * 100;
  const cifra = formatearNumero(rel, { minimumFractionDigits: 1, maximumFractionDigits: 1 }, locale);
  return { sentido, cifra: t("nucleo.franja.deltaPct", { signo: diff > 0 ? "+" : "−", cifra }, locale) };
}
