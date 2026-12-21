/**
 * El contrato del punto único tal como lo sirve hoy `useTerritoryData`: la `Vista` del núcleo
 * (`lib/core/vista.ts`) más los campos POR NIVEL que el pipeline aún expone porque la vista se
 * pide por niveles (las filas por nivel, países del mundo, contornos efectivos de cada nivel). Es
 * TRANSITORIO: la fase 3 expresa la vista con entidades y borra `CamposPorNivel`.
 *
 * Está declarado, no inferido: `useTerritoryDataDe` se anota con `TerritoryData`, así que un
 * campo nuevo que el hook devuelva sin declararlo aquí no compila
 * (`lib/__tests__/contratoVista.test.ts`).
 */
import type { Fila } from "@/lib/core/fila";
import type { Vista } from "@/lib/core/vista";
import type { GeoFeatureCollection } from "@/lib/types";
import type { FilasNivel } from "@/lib/query/territorio/filasNivel";

/** La unidad de la vista por divisiones, nombrada (ver `GeoFeatureCollection.ambito`). */
export type AmbitoDivision = NonNullable<GeoFeatureCollection["ambito"]>;

/** Los campos por nivel del pipeline de hoy. Transitorio: lo borra la fase 3. */
export interface CamposPorNivel {
  /**
   * Las filas que la vista conoce de un nivel que no es el suyo (fase 3, C6b): las de la base de
   * composición de la raíz (las provincias de España: las circunscripciones mirando una elección, con
   * el escenario resuelto por el módulo electoral; fuera, sus filas de identidad) y las de lo que se
   * compone de ella. `real: true`, las reales con las virtuales vivas, sin resolver el escenario.
   * `[]` si la vista no tiene filas de ese nivel: nadie da por hecho que haya provincias cargadas.
   * Sustituye a `provItems`, `provItemsEf`, `scenProvItems` y `scenProvAjustado`.
   */
  filasNivel: FilasNivel;
  /** Los niveles de los que `filasNivel` tiene filas. */
  nivelesConFilas: readonly string[];
  /** Filas a nivel país del mundo: nombran un ámbito que no está en la rama de la raíz. */
  paisItems: readonly Fila[];
  /**
   * Los países EFECTIVOS (la capa de contexto mundial); `undefined` mientras no llegan o no se piden.
   * Fase 3, C9d: fuera `provGeomEf`, `ccaaGeomEf` y `subregionGeomEf`, que nadie leía fuera del punto
   * único (lo que pinta un nivel es `geom`; sus padres, `padresGeom`).
   */
  paisGeomEf?: GeoFeatureCollection;
  /** El ámbito de la vista por divisiones, nombrado; `null` en el resto de vistas. */
  ambitoDivision: AmbitoDivision | null;
  /** Hay países que cambian: la capa de contexto mundial pinta `paisGeomEf`. */
  paisAfectado: boolean;
}

/** Lo que resuelve el punto único para una coordenada (el valor del contexto compartido). */
export type TerritoryData = Vista & CamposPorNivel;
