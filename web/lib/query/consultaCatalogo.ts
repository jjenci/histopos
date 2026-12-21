"use client";
// ─────────────────────────────────────────────────────────────────────────────
// LAS CONSULTAS DEL CATÁLOGO de indicadores (`/api/indicadores`): la del catálogo entero y la de la ficha
// suelta del indicador del mapa, con la misma clave y la misma caché para todos los que las leen
// (`useIndicadores`, el buscador, la reasignación, la escalera de la cinta). Aparte de `useIndicadores`
// (fase 4, D11a) para que la escalera de la cinta (`useEscaleraDeLaVista`) lea los niveles territoriales
// del catálogo sin montar `useIndicadores` entero.
// ─────────────────────────────────────────────────────────────────────────────

import { useQuery } from "@tanstack/react-query";
import { useAppStore } from "@/lib/store";
import type { AppState } from "@/lib/store/types";
import type { IndicadorDisponible, VocabularioDimensiones } from "@/lib/types";
import { errorHttp } from "@/lib/query/errorHttp";
import { metaDatoDe, registrarMetaDato } from "@/lib/core/metaDato";

const CLAVE_CATALOGO = ["indicadores", "catalogo"] as const;

export type RespuestaCatalogo = {
  indicadores: IndicadorDisponible[];
  vocabulario: VocabularioDimensiones;
  /**
   * Los niveles del dato que son peldaño de alguna escalera territorial (fase 4, D11a), en el
   * vocabulario de `cobertura[].nivel`; `null` si el servidor no los manda (uno anterior).
   */
  nivelesTerritoriales: string[] | null;
};

/** Sin vocabulario (un servidor anterior), los textos caen a los valores crudos. */
export const SIN_VOCABULARIO: VocabularioDimensiones = [];

/** La lista de niveles territoriales de una respuesta, si es una lista de textos; si no, `null`. */
export function nivelesTerritorialesDe(x: unknown): string[] | null {
  return Array.isArray(x) && x.every((n) => typeof n === "string") ? x : null;
}

async function pedir(url: string): Promise<RespuestaCatalogo> {
  const r = await fetch(url);
  if (!r.ok) throw errorHttp(r.status);
  const j = (await r.json()) as Partial<RespuestaCatalogo> & { meta?: unknown };
  // El catálogo completo trae los metadatos del dato: si el script de arranque falló, llegan
  // aquí (`lib/core/metaDato.ts`). El mismo bloque otra vez no cuenta como cambio.
  const meta = metaDatoDe(j.meta);
  if (meta) registrarMetaDato(meta);
  return {
    indicadores: j.indicadores ?? [],
    vocabulario: j.vocabulario ?? SIN_VOCABULARIO,
    nivelesTerritoriales: nivelesTerritorialesDe((j as { nivelesTerritoriales?: unknown }).nivelesTerritoriales),
  };
}

/**
 * La consulta del catálogo, para quien solo quiere LEERLO si ya está (o pedirlo cuando
 * le hace falta) sin montar `useIndicadores` entero: misma clave, misma caché.
 */
export const consultaCatalogo = {
  queryKey: CLAVE_CATALOGO,
  queryFn: () => pedir("/api/indicadores"),
  staleTime: Infinity,
  gcTime: Infinity,
} as const;

/** La consulta de la ficha suelta de un indicador (la que se pide mientras no está el catálogo). */
export function consultaFicha(codigo: string | null) {
  return {
    queryKey: ["indicadores", "ficha", codigo] as const,
    queryFn: () => pedir(`/api/indicadores?indicador=${encodeURIComponent(codigo as string)}&catalogo=1`),
    staleTime: Infinity,
    gcTime: Infinity,
  };
}

/** El código del indicador del mapa, o `null` (con una fórmula o sin dato). */
export const codigoDelMapa = (s: AppState): string | null =>
  s.dato.metrica?.kind === "indicador" ? s.dato.metrica.codigo : null;

/**
 * Los niveles territoriales que declara el catálogo (fase 4, D11a): los del catálogo entero si ya está y,
 * si no, los de la ficha suelta del indicador del mapa. Llegan en la MISMA respuesta que las fichas que
 * lee la cinta: si hay ficha, hay lista. Solo LEE la caché (no pide nada). `null` mientras no ha llegado
 * ninguna de las dos o si el servidor no los manda.
 */
export function useNivelesTerritoriales(): string[] | null {
  const codigo = useAppStore(codigoDelMapa);
  const { data: catalogo } = useQuery({ ...consultaCatalogo, enabled: false });
  const { data: ficha } = useQuery({ ...consultaFicha(codigo), enabled: false });
  return catalogo?.nivelesTerritoriales ?? ficha?.nivelesTerritoriales ?? null;
}

