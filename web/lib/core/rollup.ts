// Cierre de los acumuladores del rollup de abajo a arriba (`getObservacionesRollup`).
//
// El SQL acumula Σ v·w, Σ w, Σ v y n por padre; aquí se cierra cada fila con la regla única
// (`cerrar`, `lib/core/agregacion.ts`), la misma que cierra los agregados del cliente. Lo que el
// servidor cierra a su manera (sumar lo que no es media ponderada, cerrar con `scnt` = 0, el
// `n_hijos` del SQL) está en la tabla de la cabecera de `agregacion.ts`. Vive fuera de la ruta
// para poder probarse sin Next ni base de datos.

import { cerrar, type VarianteCierre } from "@/lib/core/agregacion";
import { indicadorAgg } from "@/lib/core/indicadores";
import type { IndicadorAgg } from "@/lib/core/metaDato";
import type { Dimensiones } from "@/lib/core/claveIndicador";
import { reconstruido } from "@/lib/core/procedencia";
import type { ObservacionRollup, ObservacionUbicacion } from "@/lib/types";

/**
 * Indicador por el que ponderar esta magnitud, con la expresión que debe tener
 * (null si se suma). Un «% del PIB» se pondera por el PIB TOTAL, no por el PIB
 * per cápita: sin `dimensiones` el peso sería ambiguo en cuanto el PIB deje de
 * estar partido en un código por forma.
 */
export function pesoDe(
  indicador: string,
  dims?: Dimensiones | null,
): { codigo: string; dimensiones?: Dimensiones } | null {
  const agg = indicadorAgg(indicador, dims);
  return agg.modo === "media_ponderada"
    ? { codigo: agg.peso, ...(agg.pesoDim ? { dimensiones: agg.pesoDim } : {}) }
    : null;
}

const SUMA: Pick<IndicadorAgg, "modo"> = { modo: "suma" };

/**
 * La regla con la que cierra el servidor: la de la medida si es una media ponderada y, si no,
 * la SUMA, también para una medida `no_agregable` (hallazgo 3 de D1a: la ruta no la pide, la
 * filtra antes con `esAutocompletable`). Se conserva tal cual: es lo que hace hoy.
 */
function reglaDelRollup(agg: IndicadorAgg): Pick<IndicadorAgg, "modo"> {
  return agg.modo === "media_ponderada" ? agg : SUMA;
}

/** La fila del SQL ya es una cifra: cierra aunque `scnt` sea 0 (el SQL no emite esa fila). */
const VARIANTE_ROLLUP: VarianteCierre = { sinMiembros: true };

export function combinarRollup(
  indicador: string,
  filas: ObservacionRollup[],
  dims?: Dimensiones | null,
): ObservacionUbicacion[] {
  const regla = reglaDelRollup(indicadorAgg(indicador, dims));
  const out: ObservacionUbicacion[] = [];
  for (const f of filas) {
    // Las columnas de la fila SON los acumuladores (`wnum`, `wden`, `snum`, `scnt`).
    const valor = cerrar(f, regla, VARIANTE_ROLLUP);
    if (valor === null) continue;
    out.push({
      clave: f.clave,
      ...(f.entidad_id != null ? { entidad_id: f.entidad_id } : {}),
      valor,
      ...(f.nivel_origen
        ? {
            procedencia: reconstruido({
              nivelOrigen: f.nivel_origen,
              nHijos: f.n_hijos,
              nHijosTotal: f.n_hijos_total,
              ...(f.cobertura_peso != null ? { coberturaPeso: f.cobertura_peso } : {}),
            }),
          }
        : {}),
    });
  }
  return out;
}
