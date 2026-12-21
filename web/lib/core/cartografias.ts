/**
 * El registro de cartografías con fecha de la fase 4 (D9), con sus nombres de siempre. Desde la fase 6
 * (H1) es un ENVOLTORIO de `lib/core/cartografia.ts`, el catálogo de cartografías por capacidades:
 * hay un solo registro, el de allí. Código nuevo, a `cartografia.ts` (`cartografiaDe`, `cartografias`,
 * `tieneFecha`, y en la cartografía `conFecha`, `dato`, `anioDefecto`…); estos nombres se quitan cuando no les quede llamante.
 *
 * Puro: sin React ni BD.
 */

import { leerCartografia, leerCartografias, type EntradaCartografia } from "./cartografia";

export {
  adoptarCartografiasGlobal,
  cartografiaConFecha,
  cartografiaDelModelo,
  cartografiasConFecha,
  cartografiasConInterpretacion,
  cartografiasRegistradas,
  codigoCabeEnCartografia,
  esCartografiaDelModelo,
  esCodigoDeInterpretacion,
  registrarCartografias,
  tieneFecha,
  tieneInterpretacionPropia,
  vaciarCartografias,
  type CartografiaConFecha,
} from "./cartografia";

/** Una entrada bien formada o nada (llega de la red o de un global). */
export function cartografiaConFechaDe(x: unknown): EntradaCartografia | undefined {
  return leerCartografia(x);
}

/** La lista validada, o `null` si no es una lista. Las entradas mal formadas se descartan. */
export function cartografiasConFechaDe(x: unknown): EntradaCartografia[] | null {
  return leerCartografias(x);
}
