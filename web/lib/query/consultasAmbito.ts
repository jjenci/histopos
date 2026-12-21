// ─────────────────────────────────────────────────────────────────────────────
// Las ubicaciones de un nivel DENTRO DE UN ÁMBITO real (los municipios de una provincia, las
// secciones de un municipio), con las MISMAS claves de React Query y la misma URL que el drill
// de `useTerritoryData`: quien las pida comparte la caché con el mapa. Abrir el desglose de una
// provincia que ya se visitó no pide nada, y entrar en ella después tampoco.
//
// Dos vías (fase 2, E17):
//  · su identidad, de la geometría (`/api/geom`): código y nombre de cada una, sin valores. Es
//    la de cualquier dato, y la única con el dominio electoral apagado;
//  · sus filas de resultados (`/api/results`), que traen además el bloque electoral: solo
//    mirando una elección (`useResultadoActivo`, que ya es falso con el dominio apagado).
//
// Cómo se pide cada nivel lo dice la jerarquía (`nivelPedido`), no su nombre: uno que se nombra por
// su clave (`porEntidad`, que marca `/api/hierarchy`: los municipios desde la fase 3, C7, las secciones
// desde C8) va por el camino general (`/api/geom?ambito=<token>&nivel=<su profundidad>`, la consulta
// del cargador genérico) y su dato por entidad (`entidad=1`, cada fila re-clavada). Ya no queda
// ninguno de la rama de la raíz por su nombre en la ruta de siempre (C8): un nivel sin profundidad
// declarada no se pide (es un error, no la ruta vieja).
// ─────────────────────────────────────────────────────────────────────────────

import type { QueryFunctionContext } from "@tanstack/react-query";
import { ambitoKey, type AmbitoRef } from "@/lib/core/ambitoPeticion";
import type { BBox } from "@/lib/core/bbox";
import { nivelDeProfundidad, profundidadDeNivel } from "@/lib/core/clave";
import type { Hierarchy } from "@/lib/core/hierarchy";
import type { GeoFeatureCollection } from "@/lib/types";
import type { ResultadosResponse } from "@/lib/dominios/electoral/tipos";
import { consultaResultadosPorClave } from "@/lib/dominios/electoral/baseProvincial";
import { consultaGeomNivel } from "./territorio/nivelServido";
import type { Cartografia } from "./territorio/red";

/**
 * La cartografía con la que se piden los niveles de la rama de la raíz: la de defecto de la raíz
 * (España solo admite la suya, § 0.3 del plan), sea cual sea la del mapa, como antes.
 */
export const CARTOGRAFIA_DE_LA_RAIZ: Cartografia = Object.freeze({ fuente: null, asOf: null });

/**
 * Cómo se pide un nivel de la rama de la raíz: si sus unidades se nombran por su clave (`porEntidad`
 * y una profundidad declarada en la jerarquía), por el camino general con esa profundidad
 * (`profundidad`); si no (`profundidad` = `null`), no se sabe pedir.
 */
export interface NivelPedido {
  nivel: string;
  profundidad: number | null;
}

/**
 * El `NivelPedido` de `nivel` según la jerarquía; `null` sin nivel. Un nivel SERVIDO (su clave es su
 * profundidad: las divisiones de otro país) no es de la rama de la raíz y lo pide su cargador con la
 * cartografía del mapa: aquí, por su nombre. Pura.
 */
export function nivelPedido(nivel: string | null, hierarchy: Pick<Hierarchy, "level">): NivelPedido | null {
  if (!nivel) return null;
  const d = hierarchy.level(nivel);
  const porClave = d?.porEntidad === true && d.profundidad != null && profundidadDeNivel(nivel) === null;
  return { nivel, profundidad: porClave ? d!.profundidad! : null };
}

/** Lo que devuelven las dos consultas: una opción de React Query con su clave y su `queryFn`. */
interface Consulta<T> {
  queryKey: readonly unknown[];
  queryFn: (ctx: QueryFunctionContext) => Promise<T>;
  staleTime: number;
}

/** Un nivel que no se sabe pedir: sin profundidad declarada o sin ámbito por el que pedirlo. */
function sinCamino(nivel: string | null): never {
  throw new Error(`nivel ${nivel ?? "?"} sin profundidad declarada o sin ámbito: no se pide`);
}

/**
 * La geometría de las ubicaciones de `n` en `ambito`, por el camino general (la consulta del cargador
 * genérico, `consultaGeomNivel`: misma clave que entrar en ese ámbito). Un nivel que no se nombra por
 * su clave, o sin ámbito, no tiene consulta: la suya falla (quien la habilita sabe que no toca).
 */
export function consultaGeomDeAmbito(n: NivelPedido | null, ambito: AmbitoRef | null): Consulta<GeoFeatureCollection> {
  if (n && n.profundidad !== null && ambito) {
    const c = consultaGeomNivel(nivelDeProfundidad(n.profundidad), ambito, CARTOGRAFIA_DE_LA_RAIZ);
    return { queryKey: c.queryKey, queryFn: (ctx) => c.queryFn({ client: ctx.client }), staleTime: c.staleTime };
  }
  return {
    queryKey: ["geom", n?.nivel ?? null, ambitoKey(ambito), "sin-camino"],
    queryFn: async () => sinCamino(n?.nivel ?? null),
    staleTime: Infinity,
  };
}

/**
 * Los resultados de `eleccionId` de las ubicaciones de `n` en `ambito`, por la entidad de cada fila,
 * re-clavada (`consultaResultadosPorClave`). Sin ámbito, los de toda la raíz: si son más que el tope
 * del servidor, se piden por las unidades bajo `raiz` (fase 3, C8: las secciones de toda España).
 */
export function consultaResultadosDeAmbito(
  n: NivelPedido | null,
  eleccionId: string | null,
  ambito: AmbitoRef | null,
  raiz: AmbitoRef | null = null,
): Consulta<ResultadosResponse> {
  const c = consultaResultadosPorClave(eleccionId ?? "", n?.nivel ?? "", ambito, null, raiz);
  return { queryKey: c.queryKey, queryFn: (ctx) => c.queryFn({ client: ctx.client }), staleTime: c.staleTime };
}

/**
 * Los resultados de `eleccionId` de las ubicaciones de `n` cuyo contorno toca `bbox` (las secciones de
 * la pantalla en la banda del zoom más honda, fase 3, C8), por la entidad de cada fila.
 */
export function consultaResultadosEnBbox(
  n: NivelPedido | null,
  eleccionId: string | null,
  bbox: BBox | null,
): Consulta<ResultadosResponse> {
  const c = consultaResultadosPorClave(eleccionId ?? "", n?.nivel ?? "", null, bbox);
  return { queryKey: c.queryKey, queryFn: (ctx) => c.queryFn({ client: ctx.client }), staleTime: c.staleTime };
}
