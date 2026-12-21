/**
 * Estilo de la frontera de los ámbitos, como funciones puras (sin MapLibre): el grosor
 * del borde según la PROFUNDIDAD de cada unidad (fase 3, C2b: sin nombres de nivel) y la
 * opacidad de la marca de «reconstruido».
 *
 * Con la frontera de detalle (niveles mixtos) conviven en una sola capa de líneas
 * unidades de varios niveles (una comunidad colapsada, sus provincias, los municipios de
 * una de ellas). Para que se distingan, cada feature lleva `rango_borde` (0 = el borde más
 * grueso) y la capa lo lee con un `match` por zoom. La capa dibuja primero lo grueso y
 * encima lo fino (`line-sort-key`), así el borde de un municipio no queda tapado por el de
 * su provincia.
 */

import type { GeoFeatureCollection } from "@/lib/types";
import { nivelDeFeature } from "@/lib/core/menuUbicacion";
import type { Hierarchy } from "@/lib/core/hierarchy";
import { RANGO_MAX, rangoFrontera } from "@/lib/core/resolucion";

export const RANGO_BORDE_PROP = "rango_borde";

/** Rango del borde: 0 mundo/país, 1 el primer nivel bajo el país, … 4 el más fino. */
export type RangoBorde = 0 | 1 | 2 | 3 | 4;
/**
 * El de un nivel sin profundidad declarada (las circunscripciones de una elección, una fusión sin
 * nivel): el de los municipios, como siempre.
 */
const RANGO_POR_DEFECTO: RangoBorde = 3;

const comoRango = (p: number): RangoBorde => Math.min(RANGO_MAX, rangoFrontera(p)) as RangoBorde;

/**
 * Rango de un nivel: el de su profundidad DECLARADA (`clamp(profundidad, 0, 4)`,
 * `lib/core/resolucion.ts`, fase 3 § B.3), sin mirar su nombre. `null` si el nivel no la declara.
 */
export function rangoDeNivel(nivel: string | null | undefined, hierarchy: Hierarchy): RangoBorde | null {
  const p = nivel ? hierarchy.level(nivel)?.profundidad : undefined;
  return typeof p === "number" && Number.isFinite(p) ? comoRango(p) : null;
}

/**
 * Rango de una feature: la profundidad que ella misma declara (las de un nivel servido la traen);
 * si no, la de su nivel real si se deduce de sus propiedades; si no (una fusión), la del nivel de
 * la vista; y sin ninguna, el de los municipios.
 */
export function rangoBorde(
  codigo: string,
  props: Record<string, unknown> | null | undefined,
  nivel: string,
  hierarchy: Hierarchy,
): RangoBorde {
  const propia = props?.profundidad;
  if (typeof propia === "number" && Number.isInteger(propia)) return comoRango(propia);
  return (
    rangoDeNivel(nivelDeFeature(codigo, props, nivel, hierarchy), hierarchy) ??
    rangoDeNivel(nivel, hierarchy) ??
    RANGO_POR_DEFECTO
  );
}

const memo = new WeakMap<GeoFeatureCollection, { nivel: string; hierarchy: Hierarchy; out: GeoFeatureCollection }>();

/**
 * Copia de la colección con `properties.rango_borde` en cada feature. No muta la entrada
 * y se recuerda por identidad (mientras el nivel y la jerarquía no cambien), de modo que
 * `coloreadoPolitico`, que también se recuerda por identidad, comparte su cálculo.
 */
export function estamparRangos(fc: GeoFeatureCollection, nivel: string, hierarchy: Hierarchy): GeoFeatureCollection {
  const previo = memo.get(fc);
  if (previo && previo.nivel === nivel && previo.hierarchy === hierarchy) return previo.out;
  const out: GeoFeatureCollection = {
    ...fc,
    features: fc.features.map((f) => {
      const props = (f.properties ?? {}) as Record<string, unknown>;
      const codigo = typeof props.clave === "string" ? props.clave : "";
      return { ...f, properties: { ...f.properties, [RANGO_BORDE_PROP]: rangoBorde(codigo, props, nivel, hierarchy) } };
    }),
  };
  memo.set(fc, { nivel, hierarchy, out });
  return out;
}

/** Zooms de la tabla; entre ellos MapLibre interpola. */
export const ZOOMS_BORDE = [1, 4, 8, 12] as const;

/** Grosor en px por rango (filas) y zoom (columnas, ver `ZOOMS_BORDE`). Estrictamente
 *  decreciente por rango en cada zoom y con razón ≥ 1,4 entre rangos contiguos: es lo
 *  que garantiza que dos niveles vecinos se distingan. */
export const ANCHO_BORDE: readonly (readonly number[])[] = [
  [1.0, 1.4, 2.2, 3.0], // 0 mundo / país
  [0.7, 1.0, 1.5, 2.0], // 1 región, comunidad
  [0.45, 0.7, 1.0, 1.4], // 2 provincia, departamento
  [0.25, 0.35, 0.6, 0.9], // 3 municipio, arrondissement
  [0, 0.15, 0.3, 0.5], // 4 sección y lo más fino
];

/** En el mapa político el borde ES el dato: se engrosa. */
export const FACTOR_POLITICO = 1.3;

/** Expresión de `line-width`: zoom en la raíz y, en cada parada, un `match` por rango. */
export function expresionAnchoBorde(politico: boolean): unknown[] {
  const k = politico ? FACTOR_POLITICO : 1;
  const expr: unknown[] = ["interpolate", ["linear"], ["zoom"]];
  ZOOMS_BORDE.forEach((z, c) => {
    const m: unknown[] = ["match", ["get", RANGO_BORDE_PROP]];
    ANCHO_BORDE.forEach((fila, rango) => m.push(rango, Math.round(fila[c] * k * 1000) / 1000));
    m.push(Math.round(ANCHO_BORDE[RANGO_POR_DEFECTO][c] * k * 1000) / 1000);
    expr.push(z, m);
  });
  return expr;
}

/** `line-sort-key`: lo fino (rango alto) se dibuja encima de lo grueso. */
export function expresionSortKeyBorde(): unknown[] {
  return ["coalesce", ["get", RANGO_BORDE_PROP], RANGO_POR_DEFECTO];
}
