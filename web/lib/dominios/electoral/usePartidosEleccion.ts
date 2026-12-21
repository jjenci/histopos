"use client";

import type { Partido } from "@/lib/types";
import { useTerritoryData } from "@/lib/query/useTerritoryData";
import { partidosDeVista } from "./vista";

/**
 * Los partidos de la elección que se mira (sigla y color): los de la extensión electoral de la
 * vista del punto único (`Vista.extensiones`). `[]` sin resultados cargados o con el dominio
 * apagado. Es como se leen fuera del pipeline: el contrato de `useTerritoryData` ya no los trae.
 */
export function usePartidosEleccion(): Partido[] {
  return partidosDeVista(useTerritoryData());
}
