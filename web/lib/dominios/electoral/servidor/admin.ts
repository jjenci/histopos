/**
 * LA ADMINISTRACIÓN DEL CATÁLOGO ELECTORAL (fase 5, P10a): las escrituras de `elections.partido`,
 * `elections.bloque` y `elections.espectro` que hacen las rutas `/api/admin/{partidos,bloques,espectro}`.
 * Salieron tal cual de `lib/queries.ts`: el núcleo no sabe de partidos ni de bloques.
 */
import { sql } from "@/lib/db";
import type { BloqueAdmin, EspectroVigente, PartidoAdmin } from "@/lib/types";

// ─────────────────────────────────────────────────────────────────────────────
// CRUD de PARTIDOS (`elections.partido`) — dato persistente.
//
// Los triggers de BD se encargan del resto: `trg_partido_entity` registra la
// entidad al insertar, `trg_partido_historia` versiona nombre/color al actualizar,
// `audit_partido` audita todo. Soft-delete con `deleted_at` (nunca borrado físico).

export async function listPartidos(): Promise<PartidoAdmin[]> {
  return sql<PartidoAdmin[]>`
    SELECT id, sigla, nombre, color_hex, canonico_id
    FROM elections.partido
    WHERE deleted_at IS NULL
    ORDER BY sigla
  `;
}

/**
 * Alta de partido. `canonico_id` autorreferente y NOT NULL: un partido nuevo es su
 * propio canónico salvo que se agrupe bajo uno existente. El CTE reserva el id para
 * poder fijar id y canonico_id en el mismo INSERT (la FK no es diferible).
 */
export async function createPartido(input: {
  sigla: string;
  nombre: string;
  color_hex: string;
  canonico_id?: number | null;
}): Promise<PartidoAdmin> {
  const [row] = await sql<PartidoAdmin[]>`
    WITH nid AS (SELECT nextval('elections.partido_id_seq') AS id)
    INSERT INTO elections.partido (id, sigla, nombre, color_hex, canonico_id)
    SELECT nid.id, ${input.sigla}, ${input.nombre}, ${input.color_hex},
           COALESCE(${input.canonico_id ?? null}::int, nid.id)
    FROM nid
    RETURNING id, sigla, nombre, color_hex, canonico_id
  `;
  return row;
}

export async function updatePartido(
  id: number,
  input: { sigla: string; nombre: string; color_hex: string; canonico_id: number },
): Promise<PartidoAdmin | null> {
  const [row] = await sql<PartidoAdmin[]>`
    UPDATE elections.partido
    SET sigla = ${input.sigla}, nombre = ${input.nombre},
        color_hex = ${input.color_hex}, canonico_id = ${input.canonico_id}
    WHERE id = ${id} AND deleted_at IS NULL
    RETURNING id, sigla, nombre, color_hex, canonico_id
  `;
  return row ?? null;
}

/** ¿Es este partido el canónico de otra familia viva? (bloquea el borrado). */
export async function partidoEsCanonicoDeOtros(id: number): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM elections.partido
    WHERE canonico_id = ${id} AND id <> ${id} AND deleted_at IS NULL
    LIMIT 1
  `;
  return rows.length > 0;
}

export async function deletePartido(id: number): Promise<boolean> {
  const res = await sql`
    UPDATE elections.partido SET deleted_at = now()
    WHERE id = ${id} AND deleted_at IS NULL
  `;
  return res.count > 0;
}

// ─────────────────────────────────────────────────────────────────────────────
// CRUD de BLOQUES del sistema (`elections.bloque`) y asignación de espectro
// (`elections.espectro`, temporal). Un Bloque agrupa familias de partidos; es una
// FUENTE PROPIA (proyección permanente sobre la fuente activa), no un escenario.

export async function listBloques(): Promise<BloqueAdmin[]> {
  return sql<BloqueAdmin[]>`
    SELECT id, label, color_hex, orden::int
    FROM elections.bloque
    ORDER BY orden
  `;
}

export async function createBloque(input: BloqueAdmin): Promise<BloqueAdmin> {
  const [row] = await sql<BloqueAdmin[]>`
    INSERT INTO elections.bloque (id, label, color_hex, orden)
    VALUES (${input.id}, ${input.label}, ${input.color_hex}, ${input.orden})
    RETURNING id, label, color_hex, orden::int
  `;
  return row;
}

export async function updateBloque(
  id: string,
  input: { label: string; color_hex: string; orden: number },
): Promise<BloqueAdmin | null> {
  const [row] = await sql<BloqueAdmin[]>`
    UPDATE elections.bloque
    SET label = ${input.label}, color_hex = ${input.color_hex}, orden = ${input.orden}
    WHERE id = ${id}
    RETURNING id, label, color_hex, orden::int
  `;
  return row ?? null;
}

/** ¿Hay alguna familia asignada (vigente) a este bloque? (bloquea el borrado). */
export async function bloqueTieneEspectro(id: string): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM elections.espectro
    WHERE bloque_id = ${id} AND valid_to IS NULL
    LIMIT 1
  `;
  return rows.length > 0;
}

export async function deleteBloque(id: string): Promise<boolean> {
  const res = await sql`DELETE FROM elections.bloque WHERE id = ${id}`;
  return res.count > 0;
}

export async function listEspectroVigente(): Promise<EspectroVigente[]> {
  return sql<EspectroVigente[]>`
    SELECT familia, bloque_id
    FROM elections.espectro
    WHERE valid_to IS NULL
    ORDER BY bloque_id, familia
  `;
}

/**
 * Reasigna (temporalmente) una familia a un bloque. Cierra la asignación vigente
 * (valid_to = hoy) e inserta la nueva (valid_from = hoy), preservando el histórico.
 * Si la asignación vigente ya empezó hoy, se actualiza en el sitio (evita colisión
 * de PK `(familia, valid_from)`). Si ya apunta al mismo bloque, no hace nada.
 */
export async function setEspectro(familia: string, bloqueId: string): Promise<void> {
  const hoy = new Date().toISOString().slice(0, 10);
  await sql.begin(async (tx) => {
    const [vig] = await tx<{ bloque_id: string; valid_from: string }[]>`
      SELECT bloque_id, valid_from::text AS valid_from
      FROM elections.espectro
      WHERE familia = ${familia} AND valid_to IS NULL
      FOR UPDATE
    `;
    if (vig?.bloque_id === bloqueId) return; // sin cambios
    if (vig && vig.valid_from === hoy) {
      await tx`
        UPDATE elections.espectro SET bloque_id = ${bloqueId}
        WHERE familia = ${familia} AND valid_from = ${hoy}::date
      `;
      return;
    }
    if (vig) {
      await tx`
        UPDATE elections.espectro SET valid_to = ${hoy}::date
        WHERE familia = ${familia} AND valid_to IS NULL
      `;
    }
    await tx`
      INSERT INTO elections.espectro (familia, bloque_id, valid_from)
      VALUES (${familia}, ${bloqueId}, ${hoy}::date)
    `;
  });
}

/** Cierra (temporalmente) la asignación vigente de una familia (queda sin bloque). */
export async function clearEspectro(familia: string): Promise<boolean> {
  const hoy = new Date().toISOString().slice(0, 10);
  const res = await sql`
    UPDATE elections.espectro SET valid_to = ${hoy}::date
    WHERE familia = ${familia} AND valid_to IS NULL AND valid_from < ${hoy}::date
  `;
  if (res.count > 0) return true;
  // Si empezó hoy, no se puede cerrar con valid_to=hoy (check valid_to>valid_from): se borra.
  const del = await sql`
    DELETE FROM elections.espectro
    WHERE familia = ${familia} AND valid_to IS NULL
  `;
  return del.count > 0;
}

