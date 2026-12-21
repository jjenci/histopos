// ─────────────────────────────────────────────────────────────────────────────
// Trazar un dato hasta los bytes de los que salió, y volver.
//
// La cadena existe de verdad para indicadores desde la migración 007:
//   observacion.snapshot_id → raw_snapshots → raw_documents → raw_sources
//   observacion.run_id      → normalization_runs
//
// Para `elections.*` y `geo.*` NO existe: esas tablas no tienen snapshot_id ni
// run_id porque se cargaron antes de que hubiera trazabilidad. La UI lo dice en
// vez de fingir un linaje vacío, que sería peor que no ofrecerlo.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import type { Consumidor, Linaje, NodoLinaje } from "../tipos";

// Los tipos viven en `tipos.ts` y no aquí: este módulo importa `lib/db`, y un
// componente de cliente que importara de aquí arrastraría `postgres` al bundle
// del navegador. Ya pasó una vez.

export async function linajeDeObservacion(id: string): Promise<Linaje> {
  const [r] = await sql<Record<string, unknown>[]>`
    SELECT o.id, o.periodo, o.valor, o.nivel, o.codigo_ine, o.tipo_dato,
           fs.id AS serie_id, fs.nombre AS serie, fs.unidad, fs.indicador,
           fs.licencia, fs.atribucion,
           r.id AS run_id, r.status, r.started_at, r.finished_at, r.mapping_version,
           r.parser_version, r.validations, r.job_id,
           s.id AS snapshot_id, s.snapshot_hash, s.fetched_at, s.http_status,
           s.content_size_bytes, s.storage_uri, s.content_sample,
           d.id AS documento_id, d.document_url, d.retrieved_at, d.content_type,
           src.source_id, src.name AS fuente, src.provider, src.official_url,
           src.license
      FROM indicadores.observacion o
      JOIN indicadores.fuente_serie fs ON fs.id = o.serie_id
      LEFT JOIN staging.normalization_runs r ON r.id = o.run_id
      LEFT JOIN raw.raw_snapshots s ON s.id = o.snapshot_id
      LEFT JOIN raw.raw_documents d ON d.id = s.document_id
      LEFT JOIN raw.raw_sources src ON src.source_id = d.source_id
     WHERE o.id = ${id}
  `;
  if (!r) return { nodos: [], sin_linaje: "La observación no existe" };

  const iso = (v: unknown) =>
    v == null ? null : v instanceof Date ? v.toISOString() : String(v);

  const nodos: NodoLinaje[] = [];

  if (r.source_id) {
    nodos.push({
      tipo: "fuente",
      id: String(r.source_id),
      titulo: String(r.fuente),
      detalle: {
        proveedor: r.provider,
        licencia: r.license,
        url: r.official_url,
      },
    });
  }
  if (r.documento_id) {
    nodos.push({
      tipo: "documento",
      id: String(r.documento_id),
      titulo: String(r.document_url),
      detalle: { capturado: iso(r.retrieved_at), tipo: r.content_type },
    });
  }
  if (r.snapshot_id) {
    nodos.push({
      tipo: "snapshot",
      id: String(r.snapshot_id),
      titulo: String(r.snapshot_hash).slice(0, 12),
      detalle: {
        hash: r.snapshot_hash,
        http: r.http_status,
        bytes: r.content_size_bytes,
        capturado: iso(r.fetched_at),
        // El blob vive en el volumen `ingest_cache`, que el contenedor web no
        // monta. Se ofrece el comando en vez de un enlace que daría 404.
        storage_uri: r.storage_uri,
        comando: r.storage_uri
          ? `docker compose run --rm ingest cat ${r.storage_uri}`
          : null,
        muestra: r.content_sample,
      },
    });
  }
  if (r.run_id) {
    nodos.push({
      tipo: "run",
      id: String(r.run_id),
      titulo: `Normalización ${r.status}`,
      detalle: {
        estado: r.status,
        inicio: iso(r.started_at),
        fin: iso(r.finished_at),
        mapping_version: r.mapping_version,
        parser_version: r.parser_version,
        contadores: r.validations,
        job_id: r.job_id,
      },
    });
  }
  nodos.push({
    tipo: "observacion",
    id: String(r.id),
    titulo: `${r.serie} · ${r.periodo}`,
    detalle: {
      valor: r.valor,
      unidad: r.unidad,
      indicador: r.indicador,
      nivel: r.nivel,
      codigo_ine: r.codigo_ine,
      tipo_dato: r.tipo_dato,
      licencia: r.licencia,
      atribucion: r.atribucion,
    },
  });

  return { nodos };
}

/**
 * Qué datos salieron de un snapshot. El camino inverso del linaje.
 *
 * `LIMIT 100` y no todo: un snapshot del FMI produce miles de observaciones y la
 * pregunta que se responde aquí es "¿qué tocó esto?", no "dame el volcado". Usa
 * `ix_observacion_snapshot`, que existe exactamente para esto.
 */
export async function consumidoresDeSnapshot(
  snapshotId: string,
): Promise<{ total_muestra: number; consumidores: Consumidor[] }> {
  const rows = await sql<Record<string, unknown>[]>`
    SELECT o.id, o.periodo, o.valor, o.codigo_ine, fs.nombre AS serie
      FROM indicadores.observacion o
      JOIN indicadores.fuente_serie fs ON fs.id = o.serie_id
     WHERE o.snapshot_id = ${snapshotId}
     ORDER BY o.id
     LIMIT 100
  `;
  return {
    total_muestra: rows.length,
    consumidores: rows.map((r) => ({
      id: String(r.id),
      periodo: String(r.periodo),
      valor: r.valor == null ? null : Number(r.valor),
      codigo_ine: (r.codigo_ine as string) ?? null,
      serie: String(r.serie),
    })),
  };
}

