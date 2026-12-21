"use client";

import type { ReactNode } from "react";
import {
  TerritoryDataContext,
  useCoordenadaActiva,
  useTerritoryDataDe,
} from "@/lib/query/useTerritoryData";

/**
 * Resuelve UNA vez el pipeline de la coordenada activa y lo reparte por contexto a todos
 * los `useTerritoryData()` de debajo. Sin él, cada llamada (mapa, paneles, leyenda,
 * fichas…) repetía los memos caros —frontera, LOD de secciones, fusiones, escenario— y
 * con un escenario activo había tantas copias de los items como componentes montados.
 *
 * Los `children` llegan ya creados: un render del provider (cambia la coordenada o llega
 * una consulta) re-renderiza solo a quien lee el contexto, no al árbol entero.
 */
export function TerritoryDataProvider({ children }: { children: ReactNode }) {
  const datos = useTerritoryDataDe(useCoordenadaActiva());
  return <TerritoryDataContext.Provider value={datos}>{children}</TerritoryDataContext.Provider>;
}
