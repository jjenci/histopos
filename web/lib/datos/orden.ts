// ─────────────────────────────────────────────────────────────────────────────
// EL ORDEN de las ediciones de un dato, de la BD (generalización, fase 4, D2):
// `indicadores.orden_fuentes(indicador, nivel, expresión completa, camino)` de la migración 175. El
// nivel es el del dato (`nivel_esquema`; la función mete sus alias detrás), la expresión es la
// COMPLETA de la celda del catálogo (igualdad, no contención), y el camino va de la raíz al ámbito
// con el ámbito dentro. 0 filas si el indicador o el nivel no existen o el nivel no tiene series.
// Con memoria: cambia con una carga y un `catalogo-refrescar`, no con el uso.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { filasEnteras } from "@/lib/errorBd";
import { memoria } from "./memoria";

type Textos = Record<string, string>;

/**
 * Clave estable de un objeto de textos: JSON con las claves ordenadas. Con memoria por objeto (se
 * pide por fila y al ordenar; un proveedor que comparte el objeto de los valores entre sus celdas, como
 * el electoral uno por partido, la calcula una vez: fase 5, P2). Los objetos de valores no se mutan.
 */
const clavesTextos = new WeakMap<Textos, string>();
export function claveTextos(o: Textos): string {
  let k = clavesTextos.get(o);
  if (k === undefined) {
    k = JSON.stringify(Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))));
    clavesTextos.set(o, k);
  }
  return k;
}

const memoriaOrden = memoria<{ sourceId: string; orden: number }[]>(2048);

/** `indicadores.orden_fuentes` (175), con memoria. */
export function ordenFuentes(
  indicador: string,
  nivel: string,
  dimensiones: Textos,
  camino: readonly number[],
): Promise<{ sourceId: string; orden: number }[]> {
  const clave = JSON.stringify([indicador, nivel, claveTextos(dimensiones), camino]);
  return memoriaOrden.leer(clave, async () =>
    filasEnteras(
      await sql<{ source_id: string; orden: number }[]>`
        SELECT f.source_id, f.orden
          FROM indicadores.orden_fuentes(${indicador}, ${nivel}, ${sql.json(dimensiones as never)}::jsonb,
                                         ${camino as number[]}::bigint[]) f
         ORDER BY f.orden`,
      "orden de las fuentes",
    ).map((f) => ({ sourceId: f.source_id, orden: f.orden })),
  );
}
