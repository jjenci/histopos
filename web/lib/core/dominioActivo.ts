/**
 * De qué DOMINIO es lo que se mira (fase 2 de la generalización, decisión 1.2). Una sola regla:
 * el de la medida; si no hay medida, el de la lente; si no, ninguno. Lo declaran sus
 * descriptores (`DescriptorMedida.dominio`, `DescriptorLente.dominio`): el núcleo no sabe qué
 * dominios hay ni pregunta por ninguno.
 *
 * Antes el dominio era un binario («elecciones» / «datos») con tres excepciones: sin métrica era
 * electoral, la lente Gobierno sin métrica era de datos y, con fronteras históricas y sin métrica,
 * tampoco era electoral (el parche de la incidencia 51).
 * Ahora sin medida no hay nada electoral: el resultado electoral es una medida explícita de su
 * dominio, la lente Gobierno es del dominio que la registra, y lo que una cartografía no admite
 * lo quita el store (`vistaParaCartografia`, `datoActivo.ts`).
 *
 * El dominio se DERIVA de la vista: no es estado, no se persiste y no viaja en la URL.
 */
import type { Lens, QueryMetric } from "@/lib/store/types";
import { catalogo, kindsOfrecidosEn, type CatalogoMedidas, type IdDominio, type VistaQueOfrece } from "./medida";

/** El dominio de una medida; `null` = del núcleo, o desconocida (de un dominio apagado). */
export function dominioDeMedida(m: QueryMetric, c: CatalogoMedidas = catalogo()): IdDominio | null {
  return c.medida(m.kind)?.dominio ?? null;
}

/**
 * El dominio de lo que se mira: el de la medida; sin medida, el de la lente si no codifica
 * ninguna (una lente que codifica una medida sin esa medida en el mapa está rancia: es el mapa
 * político); si no, ninguno.
 */
export function idDominioActivo(
  m: QueryMetric | null,
  lens: Pick<Lens, "kind">,
  c: CatalogoMedidas = catalogo(),
): IdDominio | null {
  if (m) return dominioDeMedida(m, c);
  const dl = c.lente(lens.kind);
  return dl && dl.codifica === null ? dl.dominio : null;
}

/**
 * ¿Se puede evaluar una consulta (o cualquier conjunto de medidas) mirando el dominio `activo`?
 * Cada medida tiene que ser del núcleo (un indicador se pega a cualquier ubicación) o del dominio
 * activo (los votos solo se leen mirando una elección). Una medida que el catálogo no describe
 * no se puede evaluar.
 */
export function consultaAplicable(metricas: readonly QueryMetric[], activo: IdDominio | null): boolean {
  return metricas.every((m) => medidaAplicable(m.kind, activo));
}

/**
 * ¿Se puede leer una medida de este `kind` mirando el dominio `activo`? Si es del núcleo o del
 * dominio activo (la regla de `consultaAplicable`, medida a medida).
 */
export function medidaAplicable(kind: QueryMetric["kind"], activo: IdDominio | null): boolean {
  const d = catalogo().medida(kind);
  return !!d && (d.dominio === null || d.dominio === activo);
}

/**
 * Los `kind` que se ofrecen en `vista` (`ofrecidaEn`) y se pueden leer mirando el dominio
 * `activo`: los del núcleo y los de ese dominio, en el orden del catálogo (los del dominio
 * primero). Es la lista única de los selectores de la Tabla y las Consultas: mirando un
 * indicador o sin dato no se ofrece nada de una elección, que no tendría de dónde leerse.
 */
export function kindsAplicablesEn(vista: VistaQueOfrece, activo: IdDominio | null): readonly QueryMetric["kind"][] {
  return kindsOfrecidosEn(vista).filter((k) => medidaAplicable(k, activo));
}

/**
 * Deriva cuál de una lista de pestañas está activa: la persistida si sigue siendo visible, y si
 * no la primera que lo sea (`null` si no queda ninguna).
 *
 * Se DERIVA en el render en vez de corregir el store desde un efecto: el eslint del repo prohíbe
 * `setState` dentro de efectos (`react-hooks/set-state-in-effect`), y además así el vocabulario
 * persistido (`WbSeccion`, `WbDockTab`, `WbDrawerTab`) no cambia —volver a un dominio devuelve
 * al usuario a la pestaña que tenía—.
 */
export function pestanaVisible<T>(actual: T | null, visibles: readonly T[]): T | null {
  if (actual !== null && visibles.includes(actual)) return actual;
  return visibles[0] ?? null;
}
