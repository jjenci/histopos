/**
 * La VISTA: el contrato DECLARADO del punto único (generalización, fase 2, § 2). Es lo que
 * `useTerritoryData` resuelve para una coordenada y reparte por contexto a todo lo que pinta,
 * tabula o inspecciona: la geometría, las filas neutras (`Fila`, `lib/core/fila.ts`) y las
 * medidas que se miran en ellas. Antes el contrato era el `ReturnType` del hook, así que
 * cualquier campo que el hook devolviera entraba en él sin que nadie lo decidiera (así llegó
 * `partidos`, que es del dominio electoral).
 *
 * El núcleo no lee nada de un dominio: lo que un dominio necesita llevar con la vista va en
 * `extensiones`, bajo su id, y solo lo lee su módulo (el electoral, sus partidos con
 * `usePartidosEleccion`). Una fila con el bloque de un dominio se lee con el guardián de ese
 * dominio (`esResultado` para el electoral), nunca suponiendo que está.
 *
 * La vista se pide por nivel mientras la fase 3 no la exprese con entidades: los campos de nivel
 * (`provItems`, `paisItems`, `*GeomEf`…) están en `lib/query/contratoVista.ts`, fuera del núcleo.
 */
import type { EstadoMovido } from "@/lib/query/useMovidos";
import type { GeoFeatureCollection } from "@/lib/types";
import type { Fila } from "./fila";
import { catalogo, claveMedida, type ClaveMedida, type IdDominio, type QueryMetric } from "./medida";

/** Una medida que se mira en la vista: su identidad, la medida y el dominio que la aporta. */
export interface MedidaEnVista {
  clave: ClaveMedida;
  medida: QueryMetric;
  /** `null` = del núcleo (un indicador, una fórmula). */
  dominio: IdDominio | null;
}

/** Lo que el punto único resuelve para una coordenada, sin nada de ningún dominio. */
export interface Vista {
  /** La geometría que pinta el mapa (con las fusiones aplicadas); `undefined` mientras llega. */
  geom: GeoFeatureCollection | undefined;
  /** Las filas de la vista, con las fusiones aplicadas: una por feature pintada. */
  items: readonly Fila[];
  /**
   * Las filas SIN fusionar. Las necesitan las superficies que enriquecen por su cuenta con
   * otras medidas (Tabla, Series, Dispersión) y el desglose de una fusión en sus miembros.
   */
  itemsBase: readonly Fila[];
  /** Las medidas que se miran: la del mapa primero. `[]` = sin dato. */
  medidas: readonly MedidaEnVista[];
  loading: boolean;
  /** El fallo de la consulta que gobierna la vista: un error no es una espera. */
  error: Error | null;
  /** Ids de las fusiones que se están aplicando a esta vista. */
  fusionesAplicadas: readonly string[];
  /** Ids de las reasignaciones vigentes y aplicadas (las que la tarjeta no tacha). */
  reasignacionesAplicadas: readonly string[];
  /** Id de reasignación vigente pero sin aplicar → por qué. Vacío si todas se aplican. */
  reasignacionesPendientes: ReadonlyMap<string, EstadoMovido>;
  /** Las features efectivas del nivel padre (la capa de fronteras superiores); `null` si no hay. */
  padresGeom: GeoFeatureCollection | null;
  /** Lo que cada dominio lleva con la vista, por su id. El núcleo no lo lee. */
  extensiones: Readonly<Partial<Record<IdDominio, unknown>>>;
}

/** Sin dato: ninguna medida (identidad estable). */
const SIN_MEDIDAS: readonly MedidaEnVista[] = [];

/**
 * Las medidas de una vista que mira `m`: la del mapa, ya admitida por su cartografía y con la
 * expresión del dato puesta (un indicador lleva sus `dimensiones`: su clave es la de su valor).
 * `[]` sin medida o con una que el catálogo no describe (la de un dominio apagado): eso es «sin
 * dato».
 */
export function medidasDeVista(m: QueryMetric | null): readonly MedidaEnVista[] {
  if (!m) return SIN_MEDIDAS;
  const d = catalogo().medida(m.kind);
  if (!d) return SIN_MEDIDAS;
  return [{ clave: claveMedida(m), medida: m, dominio: d.dominio }];
}

/**
 * La identidad POR CONTENIDO de las medidas de una vista que mira `m` (`""` sin dato): la clave
 * de la medida (`claveMedida`, lo que identifica el dato) y su forma, porque una fórmula editada
 * conserva su clave. Dos medidas iguales dan la misma aunque sean objetos distintos: con ella se
 * memoiza `medidasDeVista` en el punto único sin cambiar la identidad de la vista.
 */
export function claveDeMedidas(m: QueryMetric | null): string {
  return m ? `${claveMedida(m)}\u0000${JSON.stringify(m)}` : "";
}
