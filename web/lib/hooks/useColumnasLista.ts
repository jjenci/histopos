"use client";

import { INTERFAZ } from "@/lib/dominios/interfaz";
import type { QueryMetric } from "@/lib/core/medida";
import { useDominioActivo } from "@/lib/hooks/useDominioActivo";

/**
 * Las columnas que el dominio de lo que se mira añade a las listas de ubicaciones
 * (`InterfazDominio.columnasLista`: mirando una elección, la participación); ninguna si no se mira
 * nada de un dominio. Las listas las reciben por parámetro (`ListaUbicaciones`, `columnas`).
 */
export function useColumnasLista(): readonly QueryMetric[] {
  return INTERFAZ.columnasLista(useDominioActivo()?.id ?? null);
}
