/**
 * EL COLOR DE CADA PARTIDO, DE LA BD (fase 5, P10a): el del proveedor de `/api/datos` (desde P11 el único
 * camino: `/api/results` se borró). Sale de `elections.v_partido.color` (migración 181), que aplica la regla
 * de color de la jurisdicción (`elections.jurisdiccion.color_partido`) y el catálogo curado
 * (`elections.color_partido_curado`); si la vista no da ninguno, el determinista (`colorServido`).
 * `/api/catalogo` sirve la misma vista (`servidor/catalogo.ts`, con `null` para el determinista).
 *
 * Sin ids de jurisdicción ni siglas: la regla que antes estaba escrita aquí («el Congreso pinta el
 * color de la BD tal cual; las demás, el curado o uno calculado») es la columna de la jurisdicción.
 */
import { colorServido } from "@/lib/core/coloresPartido";
import { leerColoresPartido, type ColorPartidoBd } from "./sql";

/**
 * El color servido de una fila de la vista, o `null` si es el de la BD tal cual (la regla `bd`, o un
 * color propio): entonces se queda el que trae la fila, byte a byte.
 */
const distintoDelDeLaBd = (f: ColorPartidoBd): string | null => {
  const c = colorServido(f);
  return c === f.color_bd ? null : c;
};

/**
 * Por partido (id del canónico): su color servido en la PRIMERA de sus jurisdicciones (las del
 * selector, en su orden; ver `leerColoresPartido`), o `null` si es el de la BD tal cual. El valor de un
 * eje no sabe de qué elección es: un partido en varias jurisdicciones con colores distintos (solo los
 * grises: con la regla `bd` se pintan grises y con `curado`, calculados) se pinta como en la primera.
 */
export async function coloresPorPartido(): Promise<ReadonlyMap<number, string | null>> {
  const out = new Map<number, string | null>();
  for (const f of await leerColoresPartido()) {
    if (!out.has(f.partido)) out.set(f.partido, distintoDelDeLaBd(f));
  }
  return out;
}
