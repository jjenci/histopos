"use client";

// Métricas derivadas guardadas en BD (Fase 2, paso 4). Capa fina sobre
// `useSavedViews("metric")`: mapea las filas `saved_view` a `SavedMetric`
// (payload = { def: MetricExpr }) y expone un `registry` para `resolveExpr`.

import { useMemo } from "react";
import { useSavedViews } from "./useSavedViews";
import type { MetricExpr, MetricRegistry, SavedMetric } from "@/lib/core/expr";

export function useSavedMetrics() {
  const sv = useSavedViews("metric");

  const metrics: SavedMetric[] = useMemo(
    () =>
      sv.views.map((v) => ({
        id: v.id,
        label: v.label,
        def: (v.payload as { def: MetricExpr }).def,
      })),
    [sv.views],
  );

  const registry: MetricRegistry = useMemo(
    () => new Map(metrics.map((m) => [m.id, m])),
    [metrics],
  );

  return {
    metrics,
    registry,
    loading: sv.loading,
    error: sv.error,
    create: (label: string, def: MetricExpr) => sv.create.mutateAsync({ label, payload: { def } }),
    update: (id: string, label: string, def: MetricExpr) =>
      sv.update.mutateAsync({ id, label, payload: { def } }),
    remove: (id: string) => sv.remove.mutateAsync(id),
  };
}
