// ─────────────────────────────────────────────────────────────────────────────
// Expresiones de métrica (Fase 2, pasos 4-5) — métricas derivadas y guardadas.
//
// Amplía la métrica base (`QueryMetric`) con:
//  - `ref`        referencia a una métrica guardada (catálogo de 1ª clase).
//  - combinadores `delta` / `ratio` (conjunto CERRADO, no un DSL — §7.2/D4).
// Todo se evalúa con `resolveExpr` (puro). NO contamina `QueryMetric` (los paneles
// existentes siguen usando la unión base); `MetricExpr` es la capa superior que el
// catálogo de métricas guardadas y los combinadores necesitan.
// ─────────────────────────────────────────────────────────────────────────────

import type { QueryMetric } from "@/lib/store/types";
import type { Fila } from "./fila";
import { getMetricValue, type CrossContext } from "@/lib/query/evaluateQuery";
import { metricLabel, getDescriptor, type MetricTipo } from "./metrics";
import { t, type Locale } from "@/lib/i18n";

/** Referencia a una métrica guardada por id. */
export type MetricRef = { kind: "ref"; metricId: string };

/** Combinador cerrado de dos expresiones. `delta` = a−b; `ratio` = a/b. */
export type Combinador = { kind: "delta" | "ratio"; a: MetricExpr; b: MetricExpr };

/** Una expresión de métrica: base, referencia a guardada, o combinador. */
export type MetricExpr = QueryMetric | MetricRef | Combinador;

/** Métrica derivada guardada con nombre. */
export interface SavedMetric {
  id: string;
  label: string;
  def: MetricExpr;
}

/** Catálogo de métricas guardadas, indexado por id. */
export type MetricRegistry = Map<string, SavedMetric>;

function isRef(e: MetricExpr): e is MetricRef {
  return e.kind === "ref";
}
function isCombinador(e: MetricExpr): e is Combinador {
  return e.kind === "delta" || e.kind === "ratio";
}
/** ¿Es una métrica base (`QueryMetric`), no una ref ni un combinador? */
export function isBaseMetric(e: MetricExpr): e is QueryMetric {
  return e.kind !== "ref" && e.kind !== "delta" && e.kind !== "ratio";
}

export interface ResolveExprOpts {
  registry?: MetricRegistry;
  ctx?: CrossContext;
  /** Ids de métricas ya visitadas (guarda contra ciclos en `ref`). */
  seen?: Set<string>;
}

/**
 * Evalúa una expresión de métrica sobre un territorio. Las `ref` se resuelven en
 * el `registry` (con guarda de ciclos → null); los combinadores operan sobre dos
 * sub-expresiones numéricas (si alguna no es numérica → null).
 */
export function resolveExpr(
  item: Fila,
  expr: MetricExpr,
  opts: ResolveExprOpts = {},
): number | string | null {
  if (isRef(expr)) {
    const seen = opts.seen ?? new Set<string>();
    if (seen.has(expr.metricId)) return null; // ciclo
    const saved = opts.registry?.get(expr.metricId);
    if (!saved) return null; // referencia colgada → degrada a null
    return resolveExpr(item, saved.def, { ...opts, seen: new Set(seen).add(expr.metricId) });
  }
  if (isCombinador(expr)) {
    const a = resolveExpr(item, expr.a, opts);
    const b = resolveExpr(item, expr.b, opts);
    if (typeof a !== "number" || typeof b !== "number") return null;
    if (expr.kind === "delta") return a - b;
    return b !== 0 ? a / b : null;
  }
  return getMetricValue(item, expr, opts.ctx);
}

/** Etiqueta legible de una expresión (resuelve `ref` por el registro). */
export function exprLabel(expr: MetricExpr, registry?: MetricRegistry, locale: Locale = "es"): string {
  if (isRef(expr)) return registry?.get(expr.metricId)?.label ?? t("nucleo.expr.metricaBorrada", undefined, locale);
  if (isCombinador(expr)) {
    const a = exprLabel(expr.a, registry, locale);
    const b = exprLabel(expr.b, registry, locale);
    return expr.kind === "delta" ? `Δ(${a} − ${b})` : `${a} / ${b}`;
  }
  return metricLabel(expr, locale);
}

/** Métricas base (`QueryMetric`) que componen una expresión, resolviendo refs. */
export function baseMetricsOf(
  expr: MetricExpr,
  registry?: MetricRegistry,
  seen: Set<string> = new Set(),
): QueryMetric[] {
  if (isRef(expr)) {
    if (seen.has(expr.metricId)) return [];
    const saved = registry?.get(expr.metricId);
    return saved ? baseMetricsOf(saved.def, registry, new Set(seen).add(expr.metricId)) : [];
  }
  if (isCombinador(expr)) {
    return [...baseMetricsOf(expr.a, registry, seen), ...baseMetricsOf(expr.b, registry, seen)];
  }
  return [expr];
}

/** Tipo de dato de una expresión (combinadores → numérico). */
export function exprTipo(expr: MetricExpr, registry?: MetricRegistry): MetricTipo {
  if (isRef(expr)) {
    const saved = registry?.get(expr.metricId);
    return saved ? exprTipo(saved.def, registry) : "numero";
  }
  if (isCombinador(expr)) return "numero";
  return getDescriptor(expr).tipo;
}

// ─── Puente con la clasificación (bloques / pactómetro) ────────────────────────

export type GrupoKind = "grupo_pct" | "grupo_votos" | "grupo_escanos";

/**
 * Convierte un grupo de la clasificación (su lista de siglas) en una métrica base.
 * Conecta la taxonomía de Partido (bloques) con el catálogo de métricas.
 */
export function metricaDeGrupo(siglas: string[], kind: GrupoKind = "grupo_pct"): QueryMetric {
  return { kind, siglas };
}
