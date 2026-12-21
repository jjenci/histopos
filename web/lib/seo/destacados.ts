// Qué indicadores se enseñan arriba en una ficha pública: los que el catálogo ofrece primero
// (`indicador.orden_destacado`, migración 163) y, después, el resto por recencia.

import { indicadoresPorOrdenDestacado } from "@/lib/core/destacadas";

/**
 * Los preferidos del catálogo, en su orden. Sin ellos (BD anterior a la 163, o el bloque `meta`
 * aún no leído) no hay preferidos: todo va por recencia.
 */
export function indicadoresPreferidos(): readonly string[] {
  return indicadoresPorOrdenDestacado();
}

export interface CandidatoDestacado {
  indicador: string;
  anyo_hasta: number;
  n_obs: number;
}

/**
 * Hasta `max` series, de una por indicador: primero los preferidos en su orden y luego el
 * resto por año más reciente y número de observaciones (una serie con una sola observación
 * es un dato suelto, no un destacado).
 */
export function elegirDestacados<T extends CandidatoDestacado>(
  candidatos: readonly T[],
  max: number,
  preferidos: readonly string[] = indicadoresPreferidos(),
): T[] {
  const porIndicador = new Map<string, T>();
  for (const c of candidatos) if (!porIndicador.has(c.indicador)) porIndicador.set(c.indicador, c);
  const primeros = preferidos.flatMap((i) => (porIndicador.has(i) ? [porIndicador.get(i) as T] : []));
  const resto = [...porIndicador.values()]
    .filter((c) => !preferidos.includes(c.indicador))
    .sort((a, b) => b.anyo_hasta - a.anyo_hasta || b.n_obs - a.n_obs || a.indicador.localeCompare(b.indicador));
  return [...primeros, ...resto].slice(0, max);
}
