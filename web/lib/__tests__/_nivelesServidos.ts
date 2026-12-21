// Los niveles SERVIDOS de prueba (fase 3, C2b): lo que `/api/ubicaciones` sirve bajo los países
// (sus `niveles`), para los tests que antes contaban con los `adm1…adm5` que el cliente inyectaba.
// Las claves son la profundidad («1», «2»…) y el nivel del dato, un token opaco.

import type { QueryClient } from "@tanstack/react-query";
import { buildHierarchy, conNivelesServidos, type NivelServido } from "@/lib/core/hierarchy";
import type { HierarchyData } from "@/lib/types";
import { comoServida } from "./_jerarquia";
import { PROFUNDIDAD_PAIS } from "@/lib/core/clave";
import { consultaJerarquiaMundo } from "@/lib/query/territorio/nivelServido";

/** Un nivel servido de prueba: la profundidad `k`, sin etiqueta (se rotula en genérico). */
export const nivelServido = (k: number, extra: Partial<NivelServido> = {}): NivelServido => ({
  clave: String(k),
  etiqueta: null,
  etiquetaPlural: null,
  nUnidades: 10 * k,
  conFrontera: true,
  nivelDato: `adm${k}`,
  ...extra,
});

/** Los cinco niveles bajo los países que sirve el mundo en CGAZ (sin etiqueta: genéricos). */
export const NIVELES_MUNDO: readonly NivelServido[] = [1, 2, 3, 4, 5].map((k) => nivelServido(k));

/** La respuesta de `/api/ubicaciones` con unos niveles (`ambito: null` = el mundo). */
export function respuestaUbicaciones(
  niveles: readonly NivelServido[] = NIVELES_MUNDO,
  ambito: { clave: string; nombre: string; codigo: string } | null = null,
) {
  return {
    ambito: ambito ? { ...ambito, esquema: "iso_3166_1_alpha3", clase: "pais", profundidad: 0, bbox: null } : null,
    cartografia: { id: "geoboundaries_cgaz", conFecha: false },
    niveles: [
      { clave: "0", etiqueta: "País", etiquetaPlural: "Países", nUnidades: 1, conFrontera: true, nivelDato: "pais" },
      ...niveles,
    ],
    ubicaciones: [],
  };
}

/**
 * Siembra en la caché la respuesta de `/api/ubicaciones` de un ámbito (`null` = el mundo), con la
 * clave de `consultaUbicaciones`: la que pide `useHierarchy` para la vista. Los niveles servidos del
 * mundo en la cartografía de defecto los lee la jerarquía de la respuesta del mundo con sus países
 * (`consultaJerarquiaMundo`, la que siembra `sembrarJerarquia`, fase 3, C9b): con el mundo, también se ponen ahí los
 * de debajo de los países.
 */
export function sembrarUbicaciones(
  qc: QueryClient,
  token: string | null = null,
  respuesta: unknown = respuestaUbicaciones(),
  fuente: string | null = null,
  locale = "es",
): void {
  qc.setQueryData(["ubicaciones", token, fuente, locale], respuesta);
  if (token !== null || fuente !== null) return;
  const clave = consultaJerarquiaMundo(locale as "es").queryKey;
  const mundo = qc.getQueryData<{ niveles: Array<{ clave: string }> }>(clave);
  if (!mundo) return;
  const bajo = (n: { clave: string }) => Number(n.clave) > PROFUNDIDAD_PAIS;
  const suyos = ((respuesta as { niveles?: Array<{ clave: string }> } | null)?.niveles ?? []).filter(bajo);
  qc.setQueryData(clave, { ...mundo, niveles: [...mundo.niveles.filter((n) => !bajo(n)), ...suyos] });
}

/**
 * La jerarquía con los niveles servidos del mundo colgados. `data` es la que compone la aplicación
 * (`JERARQUIA_GRABADA`) o una escrita con la forma de siempre, que se compone antes como la compondría
 * la aplicación con lo que serviría `/api/ubicaciones` (`comoServida` de `./_jerarquia`; la compuesta
 * lleva la profundidad declarada en todos sus niveles).
 */
export function conDivisiones(data: HierarchyData, niveles: readonly NivelServido[] = NIVELES_MUNDO): HierarchyData {
  const compuesta = data.niveles.every((n) => n.profundidad !== undefined) ? data : comoServida(data);
  return conNivelesServidos(compuesta, niveles)!;
}

/** La jerarquía compuesta como la ve la aplicación en el mapa mundial. */
export function jerarquiaConDivisiones(data: HierarchyData, niveles: readonly NivelServido[] = NIVELES_MUNDO) {
  return buildHierarchy(conDivisiones(data, niveles));
}
