// ─────────────────────────────────────────────────────────────────────────────
// UNA SERIE por su id (`fuente_serie.id`): los valores que enseña la faceta `datos?serie=` del
// explorador (generalización, fase 4, D4). Dos pasos, y el segundo no existe sin el primero:
//
//   1. `abrirSerie(id)` lee los flags EFECTIVOS de la serie (`COALESCE(fs.x, rs.x)`) y decide con
//      `bloqueoDe` de `licencia.ts`; si no se puede servir, lanza `SerieBloqueada` (el 451 lo
//      construye `respuestaSerieBloqueada`). Una serie que no existe no tiene nada que negar: se abre y no
//      trae filas, como antes.
//   2. `servirSerie(abierta, …)` lee una página de sus observaciones para una entidad. Solo acepta
//      una serie abierta aquí (se comprueba en tiempo de ejecución): sin ella no lee nada.
//
// Antes lo decidían el proxy (sobre la URL cruda) y la ruta de la faceta, cada uno con su lectura
// de los flags; la lectura de los valores era de `facetas.ts`. Ahora la ruta abre la serie ANTES de
// resolver el urn (como cortaba el proxy: el 451 gana a un urn o un cursor malos) y `valores()`
// solo lee lo abierto.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import type { ClasificacionLicencia, FlagsLicencia } from "@/lib/core/licencias";
import { SerieBloqueada, bloqueoDe } from "./licencia";

/** Una serie cuya licencia ya se decidió: la única forma de leer sus valores. */
export interface SerieAbierta {
  readonly id: number;
  /** Sus flags efectivos; `null` si la serie no existe. */
  readonly flags: FlagsLicencia | null;
}

/** Las que abrió `abrirSerie`: una `SerieAbierta` escrita a mano no lee nada. */
const ABIERTAS = new WeakSet<SerieAbierta>();

/** Los flags efectivos de una serie: los suyos y, donde no consta, los de su fuente. */
async function flagsDeSerie(id: number): Promise<FlagsLicencia | null> {
  const [r] = await sql<{
    redistribuible: boolean | null;
    derivable: boolean | null;
    comercial: boolean | null;
    copyleft: boolean | null;
    licencia_clasificacion: string | null;
  }[]>`
    SELECT COALESCE(fs.redistribuible, rs.redistribuible) AS redistribuible,
           COALESCE(fs.derivable, rs.derivable)           AS derivable,
           COALESCE(fs.comercial, rs.comercial)           AS comercial,
           COALESCE(fs.copyleft, rs.copyleft)             AS copyleft,
           rs.licencia_clasificacion
      FROM indicadores.fuente_serie fs
      LEFT JOIN raw.raw_sources rs ON rs.source_id = fs.source_id
     WHERE fs.id = ${id}`;
  if (!r) return null;
  return {
    redistribuible: r.redistribuible,
    derivable: r.derivable,
    comercial: r.comercial,
    copyleft: r.copyleft,
    clasificacion: (r.licencia_clasificacion as ClasificacionLicencia | null) ?? null,
  };
}

/** Decide la licencia de la serie. Lanza `SerieBloqueada` si no se puede servir. */
export async function abrirSerie(id: number): Promise<SerieAbierta> {
  const flags = await flagsDeSerie(id);
  const bloqueo = bloqueoDe(flags);
  if (bloqueo !== null) throw new SerieBloqueada(id, bloqueo);
  const abierta: SerieAbierta = Object.freeze({ id, flags });
  ABIERTAS.add(abierta);
  return abierta;
}

/** Una página de valores: filtro de años, tope y la clave del último de la página anterior. */
export interface PeticionSerie {
  entidad: number;
  desde: number | null;
  hasta: number | null;
  /** Filas que se devuelven de más (`limite + 1`, para saber si hay siguiente página). */
  filas: number;
  /** La clave de orden de la última fila servida: (año, periodo, id de observación). */
  despues: { anyo: number; periodo: string; id: number } | null;
}

/**
 * Las observaciones de la serie para la entidad, en orden (año, periodo, id). Sin una serie abierta
 * por `abrirSerie` (o con `null`: una serie que ni siquiera tiene forma de id) no lee nada.
 */
export async function servirSerie(s: SerieAbierta | null, p: PeticionSerie): Promise<Record<string, unknown>[]> {
  if (s === null || !ABIERTAS.has(s)) return [];
  const rows = await sql<Record<string, unknown>[]>`
    SELECT o.id, o.anyo, o.periodo, o.fecha, o.valor, o.tipo_dato, o.valor_sd, o.valor_ic_bajo, o.valor_ic_alto
      FROM indicadores.observacion o
     WHERE o.entidad_id = ${p.entidad} AND o.serie_id = ${s.id}
       ${p.desde !== null ? sql`AND o.anyo >= ${p.desde}` : sql``}
       ${p.hasta !== null ? sql`AND o.anyo <= ${p.hasta}` : sql``}
       ${p.despues ? sql`AND (o.anyo, o.periodo, o.id) > (${p.despues.anyo}::smallint, ${p.despues.periodo}, ${p.despues.id})` : sql``}
     ORDER BY o.anyo, o.periodo, o.id
     LIMIT ${p.filas}
  `;
  return [...rows];
}
