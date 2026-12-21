/**
 * Las respuestas de un PLAN de peticiones por ámbito (`core/ambitoEfectivo.ts`) unidas en una:
 * la del propio ámbito y una por cada unidad que ha entrado en él, cada una sin lo que cuelga de
 * una unidad que ha salido. Puro; lo usan el cargador genérico (`useCargadorNivel`, también los
 * municipios desde C7 y las secciones desde C8) y los resultados de su plan (`useTerritoryData`).
 */
import { filtrarRespuesta, type PlanPeticion } from "@/lib/core/ambitoEfectivo";
import type { AmbitoRef } from "@/lib/core/ambitoPeticion";
import type { GeoFeatureCollection, Miembro } from "@/lib/types";

type GeoFeature = GeoFeatureCollection["features"][number];

/** Colección vacía ESTABLE: lo que «pide» un ámbito sin nada que pedir (todo son piezas movidas). */
export const COLECCION_VACIA: GeoFeatureCollection = Object.freeze({
  type: "FeatureCollection",
  features: [],
}) as GeoFeatureCollection;

/**
 * Las piezas de las respuestas de un plan, cada una pasada por `filtrarRespuesta` y unidas: la
 * del propio ámbito (`base`, o `null` si no se pide: un ámbito virtual) y una por cada
 * `plan.porHijo`, en su orden. `undefined` mientras falte alguna: mejor «cargando» que un mapa
 * con media comunidad.
 */
export function piezasDelPlan<T>(
  plan: PlanPeticion,
  base: { ref: AmbitoRef | null; datos: T[] | undefined } | null,
  porHijo: ReadonlyArray<T[] | undefined>,
  ancestrosBaseDe: (t: T) => readonly Miembro[],
): T[] | undefined {
  if (base && !base.datos) return undefined;
  if (porHijo.some((d) => !d)) return undefined;
  const out: T[] = base ? [...filtrarRespuesta(base.datos!, base.ref, plan, ancestrosBaseDe)] : [];
  plan.porHijo.forEach((ref, i) => out.push(...filtrarRespuesta(porHijo[i]!, ref, plan, ancestrosBaseDe)));
  return out;
}

/** ¿Se queda la respuesta del ámbito tal cual? Sin entradas ni salidas intermedias. */
export const planTrivial = (plan: PlanPeticion) => plan.porHijo.length === 0 && plan.excluir.size === 0;

/**
 * La geometría de un plan. Con un plan trivial, la MISMA colección de la caché (los memos de
 * abajo comparan por referencia); sin base ni hijos, la colección vacía estable.
 */
export function geomDelPlan(
  plan: PlanPeticion,
  base: { ref: AmbitoRef | null; datos: GeoFeatureCollection | undefined } | null,
  porHijo: ReadonlyArray<GeoFeatureCollection | undefined>,
  ancestrosBaseDe: (f: GeoFeature) => readonly Miembro[],
): GeoFeatureCollection | undefined {
  if (base && planTrivial(plan)) return base.datos;
  if (!base && plan.porHijo.length === 0) return COLECCION_VACIA;
  const features = piezasDelPlan(
    plan,
    base ? { ref: base.ref, datos: base.datos?.features } : null,
    porHijo.map((fc) => fc?.features),
    ancestrosBaseDe,
  );
  if (!features) return undefined;
  const envoltorio = base?.datos ?? porHijo[0]!;
  return { ...envoltorio, features };
}
