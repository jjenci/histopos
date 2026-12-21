"use client";

import { useMemo } from "react";
import { useQueries } from "@tanstack/react-query";
import { useAppStore } from "@/lib/store";
import { useAmbito } from "@/lib/query/useAmbito";
import { esVirtual } from "@/lib/core/ambito";
import type { Nivel } from "@/lib/store/types";
import type { CrossContext } from "./evaluateQuery";
import { electoralEncendido } from "@/lib/dominios/electoral/encendido";
import { consultaResultadosPorClave } from "@/lib/dominios/electoral/baseProvincial";
import { CARTOGRAFIA_ELECTORAL } from "@/lib/dominios/electoral/cartografia";
import { consultaResultadosCircunscripciones } from "@/lib/dominios/electoral/circunscripciones";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { useEleccionVista } from "@/lib/dominios/electoral/useEleccionVista";
import { tierDeResultado, vueltaDeResultado } from "@/lib/dominios/electoral/resultado";

/**
 * Carga los resultados de un conjunto de elecciones de referencia (para queries
 * cross-elección) al nivel/provincia activos y construye un `CrossContext`
 * indexado por periodo (el id de la elección) `→ (clave → ResultadoAmbito)`.
 *
 * Usa `useQueries` para soportar un número dinámico de elecciones sin romper las
 * reglas de hooks. Reutiliza las mismas claves de caché que `useTerritoryData`,
 * así que si una elección referenciada coincide con la activa no se vuelve a pedir.
 *
 * `opts` permite forzar el nivel/provincia en vez de leerlos del store (p. ej. la
 * serie temporal nacional siempre carga a nivel provincia, sea cual sea el nivel
 * activo del mapa). Por defecto sigue al store, comportamiento retrocompatible.
 *
 * Con el dominio electoral apagado no pide nada (fase 2, E17): ninguna medida suya referencia
 * otra elección, pero una vista rancia (la comparación con otra elección) aún las nombraría.
 */
export function useCrossEleccionData(
  eleccionIds: string[],
  opts?: { nivel?: Nivel; provincia?: string | null; vuelta?: number; tier?: number },
): {
  ctx: CrossContext;
  loading: boolean;
} {
  const storeNivel = useAppStore((s) => s.nivel);
  // La vuelta y el tier de la vista: los de la medida del resultado que se mira (fase 5, P8a2).
  const storeVuelta = useAppStore((s) => vueltaDeResultado(s.resultado));
  const storeTier = useAppStore((s) => tierDeResultado(s.resultado));
  const eleccionActiva = useEleccionVista();
  const { ambito: ambitoDrill } = useAmbito();
  const nivel = opts?.nivel ?? storeNivel;
  // Por circunscripciones (el nivel de la cartografía electoral: una elección de fuera, tarea 12): las
  // de cada elección en su vuelta y su tier (los de la vista, salvo que se pidan otros: la B de una
  // comparación), con la consulta de la vista (`consultaResultadosCircunscripciones`, P9).
  const enCircunscripciones = nivel === CARTOGRAFIA_ELECTORAL.nivel;
  const vuelta = opts?.vuelta ?? storeVuelta;
  const tier = opts?.tier ?? storeTier;
  // `opts.provincia` permite forzar el ámbito de fetch (p. ej. serie nacional a nivel
  // provincia); por defecto sigue al drill activo.
  const ambito =
    opts && "provincia" in opts
      ? opts.provincia
        ? { nivel: "provincia", codigo: opts.provincia }
        : null
      : ambitoDrill;

  // Dedup + orden estable para que el array de queries sea determinista.
  const encendido = electoralEncendido();
  const ids = useMemo(
    () => (encendido ? [...new Set(eleccionIds)].filter(Boolean).sort() : []),
    [eleccionIds, encendido],
  );
  // La A, para emparejar por entidad (abajo). Misma clave que la vista: no pide nada más.
  const circA = useQueries({
    queries: (encendido && enCircunscripciones && eleccionActiva ? [eleccionActiva] : []).map((id) =>
      consultaResultadosCircunscripciones(id, storeVuelta, storeTier)),
  });
  const itemsA = circA[0]?.data?.items;

  const results = useQueries({
    queries: ids.map((id) => {
      if (enCircunscripciones) {
        return { ...consultaResultadosCircunscripciones(id, vuelta, tier), enabled: !!id };
      }
      // La misma consulta y la misma clave que el drill: la serie de otra elección a nivel municipio
      // reusa la caché si ya se estuvo en esa provincia. Los municipios (fase 3, C7) y las provincias
      // (C6a), por su clave, con la consulta del punto único (`consultaResultadosPorClave`).
      const acota = nivel === "municipio" ? ambito : null;
      const consulta = acota ? consultaResultadosPorClave(id, nivel, acota) : consultaResultadosPorClave(id, "provincia");
      return {
        ...consulta,
        staleTime: Infinity,
        // Una comunidad VIRTUAL del escenario (`VIR:x`) no existe en la BD: acotar por
        // ella es un 400. Las otras elecciones se quedan sin municipios ahí (se ve «sin
        // datos»), en vez de pedir un error.
        enabled: !!id && !(acota && esVirtual(acota.codigo)),
      };
    }),
  });

  // `dataUpdatedAt` cambia al llegar datos; lo usamos como clave estable de deps
  // (results es un array nuevo cada render).
  const updatedKey = results.map((r) => r.dataUpdatedAt).join(",");
  const ctx = useMemo<CrossContext>(() => {
    const map: CrossContext = new Map();
    // Por circunscripciones se empareja por ENTIDAD, no por código: los Wahlkreise cambian
    // de recorte entre elecciones y el Wahlkreis 1 de 2021 no es el de 2025 (son dos
    // entidades). Cada item de otra elección toma el código de la A con su misma entidad
    // y, si no la hay, uno que no casa con nada (`entidad:<id>`): mejor un hueco que
    // comparar dos territorios distintos. Las que agrupan a otras (los Länder del tier 2) no llegan:
    // no son circunscripciones de la vista (fase 3, C13).
    const codigoA = enCircunscripciones ? new Map((itemsA ?? []).map((it) => [it.id, it.clave])) : null;
    if (codigoA && !itemsA) return map;
    ids.forEach((id, i) => {
      const data = results[i]?.data;
      if (!data) return;
      const items = codigoA ? emparejarPorEntidad(data.items, codigoA) : data.items;
      const byCodigo = new Map(items.map((it) => [it.clave, it]));
      map.set(id, byCodigo);
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, updatedKey, enCircunscripciones, itemsA]);

  const loading = results.some((r) => r.isLoading) || circA.some((r) => r.isLoading);

  return { ctx, loading };
}

/**
 * Los items de otra elección, re-clavados al código de la A con su misma entidad
 * (`id`); los que no tienen pareja, a `entidad:<id>`, que no casa con nada. Pura.
 */
export function emparejarPorEntidad(
  items: readonly ResultadoAmbito[],
  codigoA: ReadonlyMap<number, string>,
): ResultadoAmbito[] {
  return items.map((it) => {
    const codigo = codigoA.get(it.id) ?? `entidad:${it.id}`;
    return codigo === it.clave ? it : { ...it, clave: codigo };
  });
}
