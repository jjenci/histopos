import type { GeoFeatureCollection } from "@/lib/types";
import type { Fila } from "./fila";

/** Una feature del `/api/geom` (mismo alias que usa `frontera.ts`). */
type GeoFeature = GeoFeatureCollection["features"][number];

/**
 * Filas a partir de la GEOMETRÍA: la identidad de cada ubicación, sin ningún valor.
 *
 * El mapa, el breadcrumb, la ficha «Ámbito» y la tabla necesitan saber CÓMO SE LLAMA cada
 * ubicación y con qué código aunque no haya resultado ni dato que pintar. `/api/geom` ya trae
 * `clave` y `nombre` en las propiedades de cada feature, así que la identidad sale de ahí.
 * Es una fila neutra (`Fila`, generalización, fase 2, E10): no lleva campos de ningún dominio,
 * ni siquiera vacíos. Los valores se los pone después quien los tiene (el dato activo, el
 * resultado electoral, un agregado).
 *
 * Es la misma fábrica para los países del mapa mundial, las divisiones y las polities
 * históricas: no hay dos formas distintas de construir una ubicación sin datos.
 */
export function itemsDesdeGeom(features: readonly GeoFeature[] | undefined): Fila[] {
  if (!features) return [];
  return features.map((f, i) => filaDeFeature(f, i));
}

/**
 * La fila de una feature con el id dado (su índice en la colección): su clave y su nombre y, si la
 * feature los trae (las del camino general), su código y su esquema para mostrarlos. El dato casa
 * con ella por su clave (`id:N` en los países, también en el mapa histórico, C3), sin un código
 * aparte para la entidad.
 */
export function filaDeFeature(f: GeoFeature, id: number): Fila {
  const { codigo, esquema } = f.properties;
  return {
    id,
    clave: f.properties.clave,
    nombre: f.properties.nombre,
    ...(typeof codigo === "string" && codigo && typeof esquema === "string" && esquema
      ? { codigoMostrar: { esquema, codigo } }
      : {}),
  };
}

/**
 * `properties.entidad_id` de una feature (la polity del mapa histórico, la entidad de una ubicación
 * del camino general), si es un id válido: con él la ficha histórica pregunta qué dice cada fuente.
 */
export function entidadIdDe(props: GeoFeature["properties"]): number | undefined {
  const v = props.entidad_id;
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}
