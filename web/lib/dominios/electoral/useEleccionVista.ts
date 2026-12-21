"use client";

import { useAppStore } from "@/lib/store";
import { eleccionVistaDe } from "./eleccionVista";

/**
 * La elección que se ve (fase 5, P8a1): la vigente en el tiempo de la vista de la jurisdicción activa,
 * con la guardada (`eleccionId`, la caché) desempatando lo que el tiempo no distingue. Las reglas, en
 * `eleccionVista.ts`. Todo lector de la elección pasa por aquí (o por `eleccionVistaDe` sin React).
 *
 * Solo repinta cuando cambia el id que devuelve. No escucha al catálogo: lo único que de él depende
 * hoy es la elección por defecto, y al saberse la escribe el slice del tiempo en el estado.
 */
export function useEleccionVista(): string {
  return useAppStore((s) => eleccionVistaDe(s));
}
