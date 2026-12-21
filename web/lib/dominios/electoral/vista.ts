/**
 * Lo que el dominio electoral lleva con la VISTA del punto único (`Vista.extensiones`,
 * `lib/core/vista.ts`): los partidos de la elección que se mira. Antes eran un campo más del
 * contrato de `useTerritoryData` (ELL-88); el núcleo no los lee, así que van bajo el id del
 * dominio y solo los lee este módulo (`usePartidosEleccion`).
 *
 * Puro y sin React: lo importa el pipeline para poner la extensión.
 */
import type { Vista } from "@/lib/core/vista";
import type { Partido } from "@/lib/types";
import { manifiestoElectoral } from "./manifiesto";

/** La extensión electoral de una vista. */
export interface ExtensionElectoral {
  /** Los partidos de la elección que se mira (sigla y color), por sigla. */
  partidos: Partido[];
}

/** Sin partidos (identidad estable). */
const SIN_PARTIDOS: Partido[] = [];

/** Las extensiones de una vista con los partidos de su elección. */
export function extensionesElectorales(partidos: Partido[]): Vista["extensiones"] {
  const ext: ExtensionElectoral = { partidos };
  return { [manifiestoElectoral.id]: ext };
}

/** La extensión electoral de una vista, o `null` si no la lleva (dominio apagado, vista a mano). */
export function extensionElectoral(v: Pick<Vista, "extensiones">): ExtensionElectoral | null {
  const ext = v.extensiones[manifiestoElectoral.id] as Partial<ExtensionElectoral> | undefined;
  return Array.isArray(ext?.partidos) ? (ext as ExtensionElectoral) : null;
}

/** Los partidos de la elección de una vista; `[]` si no lleva la extensión electoral. */
export function partidosDeVista(v: Pick<Vista, "extensiones">): Partido[] {
  return extensionElectoral(v)?.partidos ?? SIN_PARTIDOS;
}
