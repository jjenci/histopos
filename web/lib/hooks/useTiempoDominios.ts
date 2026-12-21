"use client";

import { useMemo } from "react";
import { useQueries, type UseQueryResult } from "@tanstack/react-query";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "@/lib/store";
import { REGISTRO } from "@/lib/dominios/registro";
import { useDominioActivo } from "@/lib/hooks/useDominioActivo";
import type { Dominio, TiempoDominio } from "@/lib/dominios/tipos";

/** Los dominios encendidos que ponen algo en la cinta, en el orden del registro (no cambia). */
let conTiempo: readonly Dominio[] | null = null;
const dominiosConTiempo = (): readonly Dominio[] =>
  (conTiempo ??= REGISTRO.dominios.filter((d) => d.marcasTiempo));

/** Solo los datos de las consultas: es lo que leen las marcas. */
const soloDatos = (rs: UseQueryResult<unknown>[]): unknown[] => rs.map((r) => r.data);

/**
 * Lo que los dominios ponen en la cinta del tiempo (`Dominio.marcasTiempo`, fase 4 D10): las marcas
 * de cada uno, en el orden del registro, y el `cursor` del dominio de lo que se mira, si lo declara
 * (sin él, `null`: el cursor es el del núcleo, el periodo del dato).
 *
 * Cada dominio trae lo suyo con su `consultaTiempo` (la misma consulta que lo pide por otra vía: no
 * hay petición nueva) y lee del estado lo de su `estadoTiempo`. Las marcas solo se rehacen cuando
 * cambia una de las dos cosas.
 */
export function useTiempoDominios(): { marcas: readonly TiempoDominio[]; cursor: TiempoDominio | null } {
  const dominios = dominiosConTiempo();
  const datos = useQueries({
    queries: dominios.map((d) =>
      d.consultaTiempo
        ? { queryKey: d.consultaTiempo.queryKey, queryFn: d.consultaTiempo.queryFn, staleTime: d.consultaTiempo.staleTime }
        : { queryKey: ["tiempo-sin-consulta", d.id], queryFn: () => null, enabled: false },
    ),
    combine: soloDatos,
  });
  // `combine` da una lista nueva cada vez que cambia el estado de una consulta (cargando, refrescando):
  // se conserva la anterior si los datos son los mismos.
  const estables = useShallow((xs: unknown[]) => xs)(datos);
  const estados = useAppStore(useShallow((s) => dominios.map((d) => d.estadoTiempo?.(s) ?? null)));
  const marcas = useMemo(
    () => dominios.map((d, i) => d.marcasTiempo!({ respuesta: estables[i], estado: estados[i] ?? null })),
    [dominios, estables, estados],
  );
  const activo = useDominioActivo()?.id ?? null;
  const cursor = marcas.find((m) => m.dominio === activo) ?? null;
  return { marcas, cursor };
}
