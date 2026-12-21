// ─────────────────────────────────────────────────────────────────────────────
// Eje `referencia` (migración 143): a qué fronteras se refiere un dato de país.
//
// Lo que publican las fuentes a nivel `pais` describe las fronteras ACTUALES (es la
// ausencia del eje). En el mapa histórico eso es engañoso: la España de 1500 no es la
// de hoy. La ingesta materializa series REPARTIDAS a las fronteras de cada época
// (`referencia=epoca`), y aquí se decide cuándo pedirlas.
//
// Decisión: la expresión se fija en el DATO ACTIVO del store (`dato.dimensiones`), no
// al construir la petición. Así el Gestor de datos enseña «fronteras de la época»
// como la expresión que se está mirando, y el usuario puede volver a «fronteras
// actuales» sabiendo lo que pide; inyectarla en la petición la escondería.
// ─────────────────────────────────────────────────────────────────────────────

import type { Dimensiones } from "./claveIndicador";
import { cartografiaDe, referenciaDe } from "./cartografia";
import type { DatoActivo, QueryMetric } from "@/lib/store/types";

/** Valor del eje que piden las polities del mapa histórico. */
export const REFERENCIA_EPOCA = "epoca";

/**
 * La expresión que debe pedir el mapa para `metrica` con estas fronteras:
 *  · en el mapa histórico, un indicador sin `referencia` pasa a `referencia=epoca`;
 *  · fuera de él, `referencia=epoca` se quita (sin fronteras de época no describe nada);
 *  · `agente` y un `actual` explícito no se tocan, ni nada electoral.
 * Devuelve el MISMO objeto si no hay nada que cambiar (no invalida memos).
 */
export function dimensionesParaMapa(
  dims: Dimensiones | null | undefined,
  fuenteFronteras: string | null | undefined,
  metrica: QueryMetric | null | undefined,
): Dimensiones | null {
  const d = dims ?? null;
  if (metrica?.kind !== "indicador") return d;
  // Las series repartidas lo están a las lindes de la interpretación por defecto (`hist.reparto_*`
  // tiene por destino entidades del modelo): solo la cartografía cuyo dato es el de época las pide
  // (`referenciaDe`, `Cartografia.dato`).
  const referencia = referenciaDe(cartografiaDe(fuenteFronteras));
  if (referencia !== null) {
    if (d?.referencia !== undefined) return d;
    return { ...(d ?? {}), referencia };
  }
  if (d?.referencia !== REFERENCIA_EPOCA) return d;
  const { referencia: _fuera, ...resto } = d;
  void _fuera;
  return Object.keys(resto).length > 0 ? resto : null;
}

/** `dimensionesParaMapa` sobre un dato entero; el mismo objeto si no cambia. */
export function datoParaMapa(dato: DatoActivo, fuenteFronteras: string | null | undefined): DatoActivo {
  const dims = dimensionesParaMapa(dato.dimensiones, fuenteFronteras, dato.metrica);
  return dims === dato.dimensiones ? dato : { ...dato, dimensiones: dims };
}
