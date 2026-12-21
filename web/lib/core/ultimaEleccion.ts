// ─────────────────────────────────────────────────────────────────────────────
// LA ÚLTIMA ELECCIÓN de un país (tarea 15), de la lista que ya sirve `/api/elections`.
//
// «La última» es la más reciente que ya ha ocurrido (las que tienen fecha futura se
// cargan como calendario y no tienen resultado), UNA POR JURISDICCIÓN: un país con dos
// cámaras tiene dos. La pertenencia es la de la tarea 12, `jurisdiccion_id ?? 'ES-CD'`:
// una elección sin jurisdicción es una general española anterior a la 117, y por eso
// no tiene `pais_iso3` y hay que reconocerla aparte.
// ─────────────────────────────────────────────────────────────────────────────

import type { Eleccion } from "@/lib/types";
import { JURISDICCION_ESPANA } from "@/lib/core/coloresPartido";

const ISO3_ESPANA = "ESP";

/** ¿Es una elección de este país (ISO-3 del mapa)? */
export function esDelPais(e: Pick<Eleccion, "pais_iso3" | "jurisdiccion_id">, iso3: string): boolean {
  const iso = iso3.toUpperCase();
  if (e.pais_iso3) return e.pais_iso3.toUpperCase() === iso;
  return iso === ISO3_ESPANA && (e.jurisdiccion_id ?? JURISDICCION_ESPANA) === JURISDICCION_ESPANA;
}

/**
 * La última elección ya celebrada de cada jurisdicción del país, la más reciente primero.
 * `hoy` es `YYYY-MM-DD`; vacío si el país no tiene ninguna cargada.
 */
export function ultimasEleccionesDePais(
  todas: readonly Eleccion[],
  iso3: string,
  hoy: string,
): Eleccion[] {
  // Antes de Cristo no hay elecciones cargadas, y la comparación de textos no vale.
  if (hoy.endsWith("BC")) return [];
  const porJurisdiccion = new Map<string, Eleccion>();
  for (const e of todas) {
    if (!esDelPais(e, iso3) || e.fecha > hoy) continue;
    const j = e.jurisdiccion_id ?? JURISDICCION_ESPANA;
    const actual = porJurisdiccion.get(j);
    // Misma fecha: la de id menor, para que el resultado no dependa del orden de la lista.
    if (!actual || e.fecha > actual.fecha || (e.fecha === actual.fecha && e.id < actual.id)) {
      porJurisdiccion.set(j, e);
    }
  }
  return [...porJurisdiccion.values()].sort((a, b) =>
    a.fecha === b.fecha ? a.id.localeCompare(b.id) : a.fecha < b.fecha ? 1 : -1,
  );
}
