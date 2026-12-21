"use client";

// Los escaños PUBLICADOS de la elección activa de fuera de España (tarea 12): todas sus
// vueltas y todos sus tiers, sumados con `escanosPublicados`. Las consultas son las
// mismas (y la misma caché) que la vista por circunscripciones de `useTerritoryData`
// (`consultaResultadosCircunscripciones`, por `/api/datos` desde la fase 5, P9): la vuelta y
// el tier que se están mirando ya están cargados.

import { useMemo } from "react";
import { useQueries } from "@tanstack/react-query";
import { esEleccionExtranjera, tiersDe, vueltasDe } from "@/lib/core/eleccion";
import { escanosPublicados, type EscanosPublicados } from "@/lib/dominios/electoral/escanosPublicados";
import { consultaResultadosCircunscripciones } from "@/lib/dominios/electoral/circunscripciones";
import type { Eleccion } from "@/lib/types";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";

/** Las (vuelta, tier) de una elección de fuera; ninguna para una española. */
export function combinacionesDe(e: Eleccion | null | undefined): Array<{ vuelta: number; tier: number }> {
  if (!esEleccionExtranjera(e)) return [];
  return vueltasDe(e).flatMap((vuelta) => tiersDe(e).map((tier) => ({ vuelta, tier })));
}

export function useEscanosPublicados(e: Eleccion | null | undefined): {
  escanos: EscanosPublicados | null;
  /** Las circunscripciones de cada (vuelta, tier), para mirar una sola (un pleno). */
  listas: ResultadoAmbito[][] | null;
  loading: boolean;
} {
  const combinaciones = useMemo(() => combinacionesDe(e), [e]);
  const qs = useQueries({
    queries: combinaciones.map(({ vuelta, tier }) => consultaResultadosCircunscripciones(e!.id, vuelta, tier)),
  });
  const listo = qs.map((q) => q.dataUpdatedAt).join(",");
  const loading = qs.some((q) => q.isLoading);
  const listas = useMemo(
    () => (combinaciones.length === 0 || qs.some((q) => !q.data) ? null : qs.map((q) => q.data!.items)),
    // `listo` captura el avance de las consultas (`useQueries` da un array nuevo cada render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [combinaciones, listo],
  );
  const escanos = useMemo(
    () => (listas ? escanosPublicados(listas, e?.escanos_totales) : null),
    [listas, e],
  );
  return { escanos, listas, loading };
}
