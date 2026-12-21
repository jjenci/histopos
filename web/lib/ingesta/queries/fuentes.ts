// ─────────────────────────────────────────────────────────────────────────────
// Ficha de una fuente y las dos únicas escrituras que la app tiene permitidas
// sobre `raw.*`: su estado operativo y la evidencia de licencia.
//
// Ambas son estado humano, no evidencia capturada, y por eso no rompen la regla
// de que el raw lake es inmutable para la web. Todo lo demás de `raw.*` es de
// solo lectura desde aquí.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import type { EstadoIngestion } from "../tipos";
import { ObjetoDesconocidoError } from "../errores";
import type { ClasificacionLicencia, FlagsLicencia } from "@/lib/core/licencias";

export interface DocumentoRaw {
  id: string;
  document_url: string;
  retrieved_at: string | null;
  content_type: string | null;
  n_snapshots: number;
  ultimo_hash: string | null;
  ultimo_http: number | null;
  ultimo_tamano: number | null;
}

export interface EvidenciaLicencia {
  id: number;
  evidence_url: string;
  observed_at: string | null;
  license_name: string | null;
  attribution_text: string | null;
  captured_by: string | null;
}

export interface FichaFuente {
  source_id: string;
  nombre: string;
  provider: string;
  official_url: string;
  ingestion_status: EstadoIngestion;
  /** Vacío salvo en las descartadas, donde el CHECK obliga a que haya motivo. */
  descarte_motivo: string;
  licencia: string;
  licencia_ok: boolean;
  /**
   * Los cuatro flags tri-estado y su clasificación (migración 078). Es OTRA
   * condición distinta de `licencia_ok` (la heurística del texto): una fuente puede
   * tener licencia trazable y seguir sin clasificar, y entonces el CHECK
   * `active ⇒ clasificada` impide activarla.
   */
  licencia_flags: FlagsLicencia;
  /** Evidencia que respalda la clasificación, si es `evidencia`. */
  licencia_evidencia_id: number | null;
  /** Proyección al vocabulario `license_class` de la 054 (`raw.license_class_de`). */
  licencia_clase: string;
  atribucion_requerida: boolean;
  access_method: string | null;
  raw_format: string | null;
  update_frequency: string | null;
  territorial_level: string | null;
  notes: string | null;
  prioridad: number | null;
  tiene_adaptador: boolean;
  series_catalogadas: number;
  documentos: DocumentoRaw[];
  evidencias: EvidenciaLicencia[];
}

export class SinLicenciaError extends Error {}

/** La licencia enviada queda vacía al recortarla: es un dato mal formado (400),
 *  no un conflicto con el estado de la fuente. */
export class LicenciaVaciaError extends Error {}

/**
 * Traduce un CHECK de `raw.raw_sources` al error que explica qué falta.
 *
 * Por NOMBRE de constraint: antes cualquier 23514 se contaba como «no se puede
 * activar sin licencia», y guardar una licencia en blanco — que no activa nada —
 * recibía ese mensaje. `null` si el CHECK no es de los que este módulo sabe
 * explicar; quien llama relanza entonces el error original.
 */
export function errorDeCheck(constraint: string | undefined): Error | null {
  switch (constraint) {
    // active ⇒ licencia con texto y que no sea «pendiente/unknown/desconocida».
    case "raw_sources_check":
      return new SinLicenciaError(
        "No se puede activar una fuente sin licencia trazable. Registra la licencia " +
          "real (y su evidencia) antes de ponerla en ingesta.",
      );
    // active ⇒ los cuatro flags y su clasificación (migración 078).
    case "raw_sources_licencia_activa_check":
      return new SinLicenciaError(
        "No se puede activar una fuente con la licencia sin clasificar. Indica si es " +
          "redistribuible, derivable, comercial y copyleft antes de ponerla en ingesta.",
      );
    case "raw_sources_license_check":
      return new LicenciaVaciaError("La licencia no puede quedar vacía");
    default:
      return null;
  }
}

/** Una fuente descartada no se re-activa desde aquí: su estado lo escribe
 *  `catalog-load` a partir del CSV, así que el cambio duraría hasta la
 *  siguiente carga del catálogo. Se quita el motivo del CSV, y punto. */
export class FuenteDescartadaError extends Error {}

export async function getFicha(sourceId: string): Promise<FichaFuente | null> {
  const [s] = await sql<Record<string, unknown>[]>`
    SELECT s.source_id, s.name AS nombre, s.provider, s.official_url, s.ingestion_status,
           s.descarte_motivo,
           s.license AS licencia,
           (btrim(s.license) <> '' AND s.license !~* 'pendiente|unknown|desconocid') AS licencia_ok,
           s.redistribuible, s.derivable, s.comercial, s.copyleft,
           s.licencia_clasificacion, s.licencia_evidencia_id,
           raw.license_class_de(s.redistribuible, s.derivable, s.comercial, s.copyleft) AS licencia_clase,
           s.attribution_required AS atribucion_requerida,
           s.access_method, s.raw_format, s.update_frequency, s.territorial_level,
           s.notes, s.priority AS prioridad,
           (a.source_id IS NOT NULL) AS tiene_adaptador,
           (SELECT count(*) FROM indicadores.fuente_serie fs
             WHERE fs.source_id = s.source_id) AS series_catalogadas
      FROM raw.raw_sources s
      LEFT JOIN ops.adaptador a ON a.source_id = s.source_id
     WHERE s.source_id = ${sourceId}
  `;
  if (!s) return null;

  // Tope de 50: una fuente con miles de documentos (una serie por documento en
  // el FMI) no debe convertir la ficha en una descarga de megabytes.
  const [documentos, evidencias] = await Promise.all([
    sql<Record<string, unknown>[]>`
      SELECT d.id, d.document_url, d.retrieved_at, d.content_type,
             (SELECT count(*) FROM raw.raw_snapshots sn WHERE sn.document_id = d.id) AS n_snapshots,
             ult.snapshot_hash AS ultimo_hash,
             ult.http_status   AS ultimo_http,
             ult.content_size_bytes AS ultimo_tamano
        FROM raw.raw_documents d
        LEFT JOIN LATERAL (
               SELECT snapshot_hash, http_status, content_size_bytes
                 FROM raw.raw_snapshots sn
                WHERE sn.document_id = d.id
                ORDER BY sn.fetched_at DESC LIMIT 1) ult ON true
       WHERE d.source_id = ${sourceId}
       ORDER BY d.retrieved_at DESC NULLS LAST
       LIMIT 50`,
    sql<Record<string, unknown>[]>`
      SELECT id, evidence_url, observed_at, license_name, attribution_text, captured_by
        FROM raw.raw_license_evidence
       WHERE source_id = ${sourceId}
       ORDER BY observed_at DESC NULLS LAST`,
  ]);

  const iso = (v: unknown) =>
    v == null ? null : v instanceof Date ? v.toISOString() : String(v);

  return {
    source_id: String(s.source_id),
    nombre: String(s.nombre),
    provider: String(s.provider ?? ""),
    official_url: String(s.official_url ?? ""),
    ingestion_status: s.ingestion_status as EstadoIngestion,
    descarte_motivo: String(s.descarte_motivo ?? ""),
    licencia: String(s.licencia ?? ""),
    licencia_ok: Boolean(s.licencia_ok),
    licencia_flags: {
      redistribuible: (s.redistribuible as boolean | null) ?? null,
      derivable: (s.derivable as boolean | null) ?? null,
      comercial: (s.comercial as boolean | null) ?? null,
      copyleft: (s.copyleft as boolean | null) ?? null,
      clasificacion: (s.licencia_clasificacion as ClasificacionLicencia | null) ?? null,
    },
    licencia_evidencia_id: s.licencia_evidencia_id == null ? null : Number(s.licencia_evidencia_id),
    licencia_clase: String(s.licencia_clase ?? "desconocida"),
    atribucion_requerida: Boolean(s.atribucion_requerida),
    access_method: (s.access_method as string) ?? null,
    raw_format: (s.raw_format as string) ?? null,
    update_frequency: (s.update_frequency as string) ?? null,
    territorial_level: (s.territorial_level as string) ?? null,
    notes: (s.notes as string) ?? null,
    prioridad: s.prioridad == null ? null : Number(s.prioridad),
    tiene_adaptador: Boolean(s.tiene_adaptador),
    series_catalogadas: Number(s.series_catalogadas ?? 0),
    documentos: documentos.map((d) => ({
      id: String(d.id),
      document_url: String(d.document_url),
      retrieved_at: iso(d.retrieved_at),
      content_type: (d.content_type as string) ?? null,
      n_snapshots: Number(d.n_snapshots ?? 0),
      ultimo_hash: (d.ultimo_hash as string) ?? null,
      ultimo_http: d.ultimo_http == null ? null : Number(d.ultimo_http),
      ultimo_tamano: d.ultimo_tamano == null ? null : Number(d.ultimo_tamano),
    })),
    evidencias: evidencias.map((e) => ({
      id: Number(e.id),
      evidence_url: String(e.evidence_url),
      observed_at: iso(e.observed_at),
      license_name: (e.license_name as string) ?? null,
      attribution_text: (e.attribution_text as string) ?? null,
      captured_by: (e.captured_by as string) ?? null,
    })),
  };
}

/**
 * Cambia el estado operativo y, opcionalmente, la licencia.
 *
 * El gate de licencia lo impone un CHECK de `raw_sources` desde la migración
 * 007, no esta función: activar una fuente sin licencia trazable falla en la BD.
 * Aquí solo se traduce ese error a un mensaje que explique qué falta, en vez de
 * escupir el texto del constraint.
 */
export async function actualizarFuente(
  sourceId: string,
  cambios: { ingestion_status?: EstadoIngestion; licencia?: string },
): Promise<void> {
  const [actual] = await sql<{ ingestion_status: string }[]>`
    SELECT ingestion_status FROM raw.raw_sources WHERE source_id = ${sourceId}
  `;
  if (!actual) throw new Error(`La fuente "${sourceId}" no existe`);
  if (actual.ingestion_status === "descartada") {
    throw new FuenteDescartadaError(
      "Esta fuente está descartada en el catálogo. Para volver a considerarla, " +
        "quita su `descarte_motivo` del CSV de fuentes y recarga el catálogo.",
    );
  }

  try {
    const filas = await sql`
      UPDATE raw.raw_sources
         SET ingestion_status = coalesce(${cambios.ingestion_status ?? null}, ingestion_status),
             license = coalesce(${cambios.licencia ?? null}, license),
             updated_at = now()
       WHERE source_id = ${sourceId}
    `;
    if (filas.count === 0) throw new Error(`La fuente "${sourceId}" no existe`);
  } catch (e) {
    // 23514 = check_violation. La tabla tiene varios CHECK y no todos son el
    // gate de licencia: se distingue por el nombre del constraint.
    if (typeof e === "object" && e !== null && "code" in e && e.code === "23514") {
      const traducido = errorDeCheck(
        "constraint_name" in e ? String(e.constraint_name) : undefined,
      );
      if (traducido) throw traducido;
    }
    throw e;
  }
}

/** Guarda la prueba de la licencia: URL, texto y quién la observó. La tabla
 *  existía desde la 007 y hasta ahora no la escribía nadie. */
export async function registrarEvidencia(
  sourceId: string,
  ev: {
    evidence_url: string;
    license_name?: string;
    license_text?: string;
    attribution_text?: string;
    captured_by?: string;
  },
): Promise<void> {
  try {
    await sql`
      INSERT INTO raw.raw_license_evidence
          (source_id, evidence_url, observed_at, license_name, license_text,
           attribution_text, captured_by)
      VALUES (${sourceId}, ${ev.evidence_url}, now(), ${ev.license_name ?? null},
              ${ev.license_text ?? null}, ${ev.attribution_text ?? null},
              ${ev.captured_by ?? "web"})
    `;
  } catch (e) {
    // 23503 = foreign_key_violation: la única FK que este INSERT puede romper es
    // la de `source_id`, o sea que la fuente no existe. Es un 404, no un 500.
    if (typeof e === "object" && e !== null && "code" in e && e.code === "23503") {
      throw new ObjetoDesconocidoError(`La fuente "${sourceId}" no existe`);
    }
    throw e;
  }
}
