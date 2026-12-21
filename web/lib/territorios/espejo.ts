// ─────────────────────────────────────────────────────────────────────────────
// Las fronteras de OpenHistoricalMap en geo.entidad_frontera son un ESPEJO de
// hist.territory_shape (migración 134 §6): cada `hist-ohm-sync` reescribe su
// geometría, fechas y certeza desde la linde y borra las filas cuya linde ya no
// existe. Editarlas a mano aquí no llega al mapa histórico (que lee hist.v_shape)
// y el sync siguiente las deshace. Se corrigen como linde editorial (migración
// 154), no con estas rutas: aquí se rechazan con un 409 que enseña el camino.
//
// Es la única barrera mientras `geo.gestion_frontera_*` no lo rechace por sí
// mismas (guard DM006, recomendado como migración aparte).
// ─────────────────────────────────────────────────────────────────────────────

import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { MENSAJE_SOLO_LECTURA, URL_PROCEDIMIENTO_EDITORIAL } from "@/lib/core/territorios";

export { MENSAJE_SOLO_LECTURA, URL_PROCEDIMIENTO_EDITORIAL };

/** ¿El contorno (por id) es una fila espejo de una linde de OHM? */
export async function fronteraEspejada(id: number): Promise<boolean> {
  const r = await sql<{ n: number }[]>`
    SELECT 1 AS n FROM geo.entidad_frontera
     WHERE id = ${id} AND origen_modelo = 'hist.territory_shape' LIMIT 1`;
  return r.length > 0;
}

/**
 * ¿Alguna de estas entidades tiene filas espejo en esa fuente? Se mira el par
 * entidad+fuente y no la fila vigente: así tampoco se cuela una fila de gestión
 * nueva en la capa de OHM ni queda a medias lo que `poner` hace sin vigente.
 */
export async function entidadFuenteEspejada(entidades: number[], fuente: string): Promise<boolean> {
  const r = await sql<{ n: number }[]>`
    SELECT 1 AS n FROM geo.entidad_frontera
     WHERE entidad_id = ANY(${entidades}::bigint[]) AND fuente_id = ${fuente}
       AND origen_modelo = 'hist.territory_shape' LIMIT 1`;
  return r.length > 0;
}

/** El 409 de «solo lectura», con el enlace al procedimiento en `ayuda` y en el mensaje. */
export function respuestaSoloLectura(): NextResponse {
  return NextResponse.json(
    { error: "read_only", codigo: "OHM_ESPEJO", message: MENSAJE_SOLO_LECTURA, ayuda: URL_PROCEDIMIENTO_EDITORIAL },
    { status: 409 },
  );
}
