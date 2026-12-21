// La linde editorial (migración 154) que pinta el mapa histórico de una entidad en
// una fecha, para la ficha. Tolera una BD sin la 154: `hist.v_shape` existe desde
// antes y sin ella no devuelve filas editoriales; el catálogo `hist.linde_editorial`
// (la nota, el estado respecto a OHM) solo se lee si existe.

import { sql } from "@/lib/db";
import { claveDeSrcRef, type LindeEditorialFicha } from "@/lib/core/lindeEditorial";

type Fila = { src_ref: string; confidence: string; fuente: string; licencia: string };

/** 42P01 = undefined_table: la tabla desapareció entre la comprobación y la lectura. */
function esTablaAusente(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: unknown }).code === "42P01";
}

/**
 * La linde editorial vigente de la entidad en `fecha` (texto `AAAA-MM-DD`, con ` BC`
 * si es anterior a Cristo), o `null` si no hay: sin fecha, sin linde editorial en
 * ese momento o sin la migración 154.
 */
export async function getLindeEditorialHist(polityId: string, fecha: string | null): Promise<LindeEditorialFicha | null> {
  if (!fecha) return null;
  // Las lindes editoriales de los territorios de los que la entidad es soberana,
  // con la regla del mapa: primero la que cubre la fecha, y la más reciente.
  const [sh] = await sql<Fila[]>`
    SELECT s.src_ref, s.confidence, s.fuente, s.licencia
      FROM hist.v_tie t
      JOIN hist.v_shape s ON s.territory_id = t.territory_id
     WHERE t.subject_id = ${polityId} AND t.tie_type = 'sovereign_of'
       AND s.src_ref LIKE 'editorial:%'
       AND s.possible @> ${fecha}::text::date
     ORDER BY (t.possible @> ${fecha}::text::date) DESC, lower(s.possible) DESC NULLS LAST, s.id
     LIMIT 1
  `;
  const clave = claveDeSrcRef(sh?.src_ref);
  if (!sh || !clave) return null;

  let nota: string | null = null;
  let ohmEstado: string | null = null;
  const [{ ok }] = await sql<{ ok: boolean }[]>`SELECT to_regclass('hist.linde_editorial') IS NOT NULL AS ok`;
  if (ok) {
    try {
      const [le] = await sql<{ nota: string; ohm_estado: string }[]>`
        SELECT nota, ohm_estado FROM hist.linde_editorial WHERE clave = ${clave}`;
      if (le) {
        nota = le.nota;
        ohmEstado = le.ohm_estado;
      }
    } catch (e) {
      if (!esTablaAusente(e)) throw e;
    }
  }
  return { clave, confianza: sh.confidence, nota, fuente: sh.fuente, licencia: sh.licencia, ohmEstado };
}
