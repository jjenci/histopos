"use client";

import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAppStore } from "@/lib/store";
import type { Clasificacion } from "@/lib/clasificacion";
import { errorHttp } from "@/lib/query/errorHttp";
import { electoralEncendido } from "@/lib/dominios/electoral/encendido";

async function fetchClasifSistema(): Promise<Clasificacion> {
  const r = await fetch("/api/clasificacion-sistema");
  if (!r.ok) throw errorHttp(r.status);
  return r.json();
}

/**
 * Carga la clasificación del sistema desde BD (canónica + temporal) y la inyecta
 * en el store. Si la API falla, se mantiene la constante ya sembrada en el slice
 * (fallback offline). Pensado para llamarse una vez en el shell (Cockpit).
 *
 * Es la clasificación de los partidos: del dominio electoral, que la siembra (`Dominio.
 * clasificaciones`). Con él apagado no hay nada que sincronizar y no se pide (fase 2, E17).
 */
export function useSyncSistemaClasificacion() {
  const replaceSistema = useAppStore((s) => s.replaceSistema);
  const { data } = useQuery({
    enabled: electoralEncendido(),
    queryKey: ["clasificacion-sistema"],
    queryFn: fetchClasifSistema,
    staleTime: 60 * 60 * 1000,
  });
  useEffect(() => {
    if (data && Array.isArray(data.grupos) && data.grupos.length > 0) replaceSistema(data);
  }, [data, replaceSistema]);
}
