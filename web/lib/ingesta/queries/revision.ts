// ─────────────────────────────────────────────────────────────────────────────
// La cola de revisión humana: `staging.unmapped_raw_records`.
//
// Aquí llega lo que el pipeline clasificó como `no_mapeable`, que NO es lo mismo
// que `filtrar`. Filtrar es "fuera de alcance y bien clasificado" (los agregados
// "World" del FMI) y no deja rastro. No-mapeable es "deberíamos saber colocar
// esto y no sabemos", y deja una fila aquí. Mezclar las dos cosas inundaría esta
// bandeja y la volvería inútil, que es exactamente lo que se quiere evitar.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";

export interface SinMapear {
  id: string;
  source_id: string;
  reason: string;
  raw_pointer: Record<string, unknown> | null;
  sample_payload: Record<string, unknown> | null;
  created_at: string | null;
  reviewed: boolean;
}

export interface GrupoSinMapear {
  source_id: string;
  reason: string;
  n: number;
}

/** Agrupado por (fuente, motivo): el bucle S8 trabaja por patrones, no fila a
 *  fila. Trescientas series que fallan por la misma razón son un problema, no
 *  trescientos. */
export async function agruparSinMapear(): Promise<GrupoSinMapear[]> {
  const rows = await sql<{ source_id: string; reason: string; n: string }[]>`
    SELECT source_id, reason, count(*) AS n
      FROM staging.unmapped_raw_records
     WHERE reviewed = false
     GROUP BY 1, 2
     ORDER BY count(*) DESC
  `;
  return rows.map((r) => ({ source_id: r.source_id, reason: r.reason, n: Number(r.n) }));
}

export async function listarSinMapear(
  filtro: { source_id?: string; reason?: string } = {},
  limite = 200,
): Promise<SinMapear[]> {
  const rows = await sql<Record<string, unknown>[]>`
    SELECT id, source_id, reason, raw_pointer, sample_payload, created_at, reviewed
      FROM staging.unmapped_raw_records
     WHERE reviewed = false
       AND (${filtro.source_id ?? null}::text IS NULL OR source_id = ${filtro.source_id ?? null})
       AND (${filtro.reason ?? null}::text IS NULL OR reason = ${filtro.reason ?? null})
     ORDER BY created_at DESC
     LIMIT ${limite}
  `;
  return rows.map((r) => ({
    id: String(r.id),
    source_id: String(r.source_id),
    reason: String(r.reason),
    raw_pointer: (r.raw_pointer as Record<string, unknown>) ?? null,
    sample_payload: (r.sample_payload as Record<string, unknown>) ?? null,
    created_at:
      r.created_at instanceof Date ? r.created_at.toISOString() : (r.created_at as string) ?? null,
    reviewed: Boolean(r.reviewed),
  }));
}

/**
 * Marca como revisadas. Es la única escritura de la app en `staging.*`.
 *
 * No borra: `reviewed = true` significa "un humano ya ha mirado esto", y el
 * registro sigue ahí para poder reconstruir por qué en su día no supimos colocar
 * una serie. Borrarlo perdería justo la información que hace útil el bucle.
 */
export async function marcarRevisadas(ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const filas = await sql`
    UPDATE staging.unmapped_raw_records
       SET reviewed = true
     WHERE id = ANY(${ids}::uuid[]) AND reviewed = false
  `;
  return filas.count;
}

/** Marca de golpe todo un patrón (fuente + motivo). Revisar 300 filas idénticas
 *  a mano no es revisar, es teclear. */
export async function marcarGrupoRevisado(
  sourceId: string,
  reason: string,
): Promise<number> {
  const filas = await sql`
    UPDATE staging.unmapped_raw_records
       SET reviewed = true
     WHERE source_id = ${sourceId} AND reason = ${reason} AND reviewed = false
  `;
  return filas.count;
}
