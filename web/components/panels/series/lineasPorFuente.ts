// «Una línea por fuente» en las Series: de las filas por sujeto y las series por
// fuente de `useSerieDato` a las líneas del gráfico. El COLOR sigue siendo el sujeto
// y el TRAZO dice la fuente (`trazoDe`): cada uno codifica una sola cosa. Con más de
// tres sujetos el gráfico se vuelve ilegible (sujetos × fuentes líneas), así que se
// recorta y se dice cuántos quedan fuera.

import type { ChartSerie } from "@/components/charts/LineChart";
import { trazoDe } from "@/lib/core/fuentes";
import { claveSujeto, type Sujeto } from "@/lib/core/sujeto";
import type { SerieFuente } from "@/lib/query/useSerieDato";

/** Sujetos que se dibujan, como mucho, con una línea por fuente. */
export const MAX_SUJETOS_POR_FUENTE = 3;

/** Una fila «sujeto según una fuente»: la misma para el gráfico, la tabla y el CSV. */
export interface FilaPorFuente {
  sujeto: Sujeto;
  nombre: string;
  color: string;
  valores: Array<number | null>;
  /** `claveSujeto|idFuente`, estable. */
  clave: string;
  dash?: string;
}

/**
 * `sinColor`: el de un sujeto sin color propio, el neutro de «Otros» del tema vigente
 * (`colorOtros(tokens)`, §4.2). Lo da quien llama, que es quien lee los tokens.
 */
export function lineasPorFuente(
  filas: ReadonlyArray<{ sujeto: Sujeto; nombre: string; color?: string | null }>,
  porFuente: readonly SerieFuente[],
  nombres: Readonly<Record<string, string>>,
  sinColor: string,
): { series: ChartSerie[]; filas: FilaPorFuente[]; recortados: number } {
  const dibujadas = filas.slice(0, MAX_SUJETOS_POR_FUENTE);
  const salida: FilaPorFuente[] = [];
  for (const f of dibujadas) {
    for (const pf of porFuente) {
      const valores = pf.series.get(claveSujeto(f.sujeto));
      if (!valores) continue;
      const dash = trazoDe(pf.posicion);
      salida.push({
        sujeto: f.sujeto,
        nombre: `${f.nombre} · ${nombres[pf.id] ?? pf.id}`,
        color: f.color ?? sinColor,
        valores,
        clave: `${claveSujeto(f.sujeto)}|${pf.id}`,
        ...(dash ? { dash } : {}),
      });
    }
  }
  const series: ChartSerie[] = salida.map((x) => ({
    label: x.nombre,
    color: x.color,
    values: x.valores,
    ...(x.dash ? { dash: x.dash } : {}),
  }));
  return { series, filas: salida, recortados: Math.max(0, filas.length - dibujadas.length) };
}
