"use client";

import { useDominioActivo } from "@/lib/hooks/useDominioActivo";
import { manifiestoElectoral } from "./manifiesto";

/**
 * ¿Se mira el resultado de una elección? Sí si el dominio activo (`useDominioActivo`: el de la
 * medida, o el de la lente sin medida) es el electoral: el resultado o cualquier medida que se lee
 * de él (el % de un partido, la participación, el ganador en otra elección). Sin dato, con un
 * indicador, con la lente Gobierno o con el dominio apagado, no.
 *
 * Es de donde sale, fuera del módulo, la pregunta «¿hay que pedir resultados?» del punto único
 * (`useTerritoryData`) y de las piezas movidas por el escenario (`useMovidos`). Sustituye al
 * binario «elecciones» / «datos» que tenía la interfaz (fase 2 de la generalización, E16).
 */
export function useResultadoActivo(): boolean {
  return useDominioActivo()?.id === manifiestoElectoral.id;
}
