"use client";

import { useSyncExternalStore } from "react";
import type { CompareEje } from "@/lib/core/compare";
import type { MetricTipo } from "@/lib/core/metrics";
import type { Fila } from "@/lib/core/fila";

/**
 * Lo que el lienzo ha RESUELTO de la comparación activa y otras superficies necesitan
 * leer sin volver a resolverlo: el export (CSV/GeoJSON con la B, PNG con el rótulo).
 *
 * Es el gemelo de `lib/map/instancia.ts`: un registro de un solo hueco que escribe
 * `MapCanvas` y lee quien exporte. La comparación en sí (eje, B, modo) vive en el store;
 * aquí van solo sus DERIVADOS —items de la B, nombres, rótulo—, que dependen de datos de
 * red que ya tiene el lienzo. Volver a pedirlos desde el botón de exportar duplicaría el
 * pipeline entero de la B de ubicación.
 */
export interface ComparacionResuelta {
  eje: CompareEje;
  itemsB: readonly Fila[];
  nombreA: string;
  nombreB: string;
  tipo: MetricTipo;
  rotulo: string;
}

let actual: ComparacionResuelta | null = null;
const oyentes = new Set<() => void>();

export function publicarComparacion(c: ComparacionResuelta | null) {
  actual = c;
  for (const fn of oyentes) fn();
}

function suscribir(fn: () => void) {
  oyentes.add(fn);
  return () => {
    oyentes.delete(fn);
  };
}

/** La comparación resuelta por el lienzo, o `null`. */
export function useComparacionResuelta(): ComparacionResuelta | null {
  return useSyncExternalStore(suscribir, () => actual, () => null);
}
