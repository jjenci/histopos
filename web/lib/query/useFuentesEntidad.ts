"use client";

import { useQuery } from "@tanstack/react-query";
import { errorHttp, reintentarSiTransitorio } from "@/lib/query/errorHttp";
import type { FuenteHistDeEntidad } from "@/lib/types";

/**
 * Qué dice cada fuente de una entidad en una fecha, para la ficha.
 *
 * Se pide solo cuando alguien mira esa entidad y hay un año: son unas pocas filas sin
 * geometría, pero el mapa pasa el cursor por doscientos países en un gesto. No cambian
 * mientras la app está abierta, porque solo se recargan por ingesta.
 */
export function useFuentesEntidad(entidadId: number | null | undefined, asOf: string | null | undefined) {
  const activa = !!entidadId && !!asOf;
  const { data, isLoading, isError } = useQuery({
    enabled: activa,
    queryKey: ["hist", "fuentes-entidad", entidadId, asOf],
    queryFn: async (): Promise<FuenteHistDeEntidad[]> => {
      const url = `/api/hist/fuentes-entidad?entidad=${encodeURIComponent(String(entidadId))}&asOf=${encodeURIComponent(asOf as string)}`;
      const r = await fetch(url);
      if (!r.ok) throw errorHttp(r.status, url);
      const { fuentes } = (await r.json()) as { fuentes: FuenteHistDeEntidad[] };
      return fuentes;
    },
    staleTime: Infinity,
    // Un 5xx pasajero (la BD ocupada) se reintenta antes de decir «no se ha podido cargar» (fase 7, R10).
    retry: reintentarSiTransitorio,
  });
  return { fuentes: data ?? [], cargando: activa && isLoading, error: isError };
}
