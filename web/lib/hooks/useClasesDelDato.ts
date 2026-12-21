"use client";

import { useMemo } from "react";
import { useAppStore } from "@/lib/store";
import { claveClases, type ClasificacionDato } from "@/lib/core/clasesDato";
import type { QueryMetric } from "@/lib/store/types";

/**
 * La clasificación de clases que el mapa aplica a `metrica`, o `null`: hace falta
 * que haya una activa Y que sea la del dato que se está mirando (`claveClases`: cualquier
 * medida numérica, un indicador, una fórmula o el % de un partido). Cambiar de dato
 * no la desactiva (sigue aplicada para cuando se vuelva), pero tampoco pinta un dato
 * con los tramos de otro.
 */
export function useClasesDelDato(metrica: QueryMetric | null): ClasificacionDato | null {
  const clasificaciones = useAppStore((s) => s.clasificacionesDato);
  const activaId = useAppStore((s) => s.clasificacionDatoActivaId);
  return useMemo(() => {
    const clave = metrica ? claveClases(metrica) : null;
    if (!activaId || !clave) return null;
    const c = clasificaciones.find((x) => x.id === activaId);
    return c && c.clave === clave && c.clases.length > 0 ? c : null;
  }, [clasificaciones, activaId, metrica]);
}
