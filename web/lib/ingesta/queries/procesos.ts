// ─────────────────────────────────────────────────────────────────────────────
// SQL de la pantalla de Procesos.
//
// Va aparte de `lib/queries.ts` (que ya pasa de 1.400 líneas y habla del
// explorador) porque esto es otro dominio: el estado de la tubería, no el dato.
//
// Regla de coste, porque esta pantalla se refresca sola cada 15 s: **ninguna
// consulta de aquí toca `indicadores.observacion`**. Los contadores salen del
// jsonb `validations` que el pipeline ya deja en cada run, y el volumen total de
// una tabla de hechos se estima con `pg_class.reltuples`. Un `count(*)` sobre
// millones de filas cada quince segundos convertiría el panel en el problema.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { conVistaOpcional } from "../tolerancia";
import type {
  DiaRuns,
  Embudo,
  FuenteEstado,
  JobResumen,
  Pulso,
  ResumenProcesos,
  RunResumen,
  Vigilancia,
} from "../tipos";

/** Postgres devuelve los agregados de bigint como string cuando pasan de 2^53;
 *  aquí no llegan, pero el `Number()` deja el tipado honesto. */
const num = (v: unknown): number => (v == null ? 0 : Number(v));

async function getEmbudo(): Promise<Embudo> {
  // Las descartadas salen del embudo y se cuentan aparte: si entraran en
  // "catalogadas", la caída hacia "con adaptador" contaría como hueco algo que
  // ya se decidió que nunca va a tener adaptador.
  const [row] = await sql<{ c: string; d: string; a: string; s: string; p: string }[]>`
    SELECT (SELECT count(*) FROM raw.raw_sources
             WHERE ingestion_status <> 'descartada')                     AS c,
           (SELECT count(*) FROM raw.raw_sources
             WHERE ingestion_status = 'descartada')                      AS d,
           (SELECT count(*) FROM ops.adaptador)                          AS a,
           (SELECT count(DISTINCT source_id) FROM indicadores.fuente_serie) AS s,
           (SELECT count(*) FROM indicadores.fuente_serie)               AS p
  `;
  return {
    catalogadas: num(row.c),
    descartadas: num(row.d),
    con_adaptador: num(row.a),
    con_series: num(row.s),
    series_publicadas: num(row.p),
  };
}

async function getPulso(): Promise<Pulso> {
  const [row] = await sql<{ cap: string | null; jf: string; sm: string }[]>`
    SELECT (SELECT max(fetched_at) FROM raw.raw_snapshots)          AS cap,
           (SELECT count(*) FROM ops.job
             WHERE estado IN ('failed','timeout')
               AND creado_en > now() - interval '7 days')           AS jf,
           (SELECT count(*) FROM staging.unmapped_raw_records
             WHERE reviewed = false)                                AS sm
  `;
  return {
    ultima_captura: row.cap,
    jobs_fallidos_7d: num(row.jf),
    sin_mapear_total: num(row.sm),
  };
}

/**
 * Una fila por fuente catalogada, con todo lo que la matriz necesita.
 *
 * Los laterales van como subconsultas correlacionadas en vez de como JOINs
 * agregados: son 22 filas y cada lateral usa su propio índice
 * (`ix_runs_source_started`, `ix_raw_documents_source`, …), lo que sale más
 * barato y mucho más legible que cinco CTEs agrupando tablas enteras.
 */
async function getFuentes(): Promise<Omit<FuenteEstado, "dias" | "vigilancia">[]> {
  const rows = await sql<Record<string, unknown>[]>`
    SELECT s.source_id,
           s.name                                        AS nombre,
           s.provider,
           s.ingestion_status,
           s.descarte_motivo,
           s.license                                     AS licencia,
           -- Mismo criterio que el CHECK de raw_sources, para que la UI no diga
           -- "licencia OK" de algo que la BD rechazaría activar.
           (btrim(s.license) <> '' AND s.license !~* 'pendiente|unknown|desconocid')
                                                         AS licencia_ok,
           s.update_frequency,
           s.priority                                    AS prioridad,
           (a.source_id IS NOT NULL)                     AS tiene_adaptador,
           coalesce(a.soporta_descubrimiento, false)     AS soporta_descubrimiento,

           (SELECT count(*) FROM indicadores.fuente_serie fs
             WHERE fs.source_id = s.source_id)           AS series_catalogadas,

           (SELECT count(*) FROM staging.unmapped_raw_records u
             WHERE u.source_id = s.source_id AND u.reviewed = false) AS sin_mapear,

           (SELECT max(sn.fetched_at)
              FROM raw.raw_snapshots sn
              JOIN raw.raw_documents d ON d.id = sn.document_id
             WHERE d.source_id = s.source_id)            AS ultima_captura,

           ur.status                                     AS ultimo_run_estado,
           ur.started_at                                 AS ultimo_run_en,
           -- Volumen del último run publicado, no acumulado histórico: sumar
           -- todos los runs contaría dos veces cada reingesta idempotente.
           coalesce((up.validations->>'observaciones')::bigint, 0)     AS observaciones,
           coalesce((up.validations->>'series_publicadas')::bigint, 0) AS series_publicadas,
           coalesce((up.validations->>'series_filtradas')::bigint, 0)  AS filtradas,

           uj.estado                                     AS ultimo_job_estado,
           uj.creado_en                                  AS ultimo_job_en,
           -- Los jobs watch (migración 146) también llevan args->>'source': sin excluirlos,
           -- una comprobación bloquearía ▸ y su fallo taparía el de la última ingesta.
           (SELECT j2.id FROM ops.job j2
             WHERE j2.estado IN ('queued','claimed','running')
               AND j2.comando <> 'watch'
               AND j2.args->>'source' = s.source_id
             ORDER BY j2.creado_en DESC LIMIT 1)         AS job_activo,
           (SELECT j3.id FROM ops.job j3
             WHERE j3.estado IN ('queued','claimed','running')
               AND j3.comando = 'watch'
               AND j3.args->>'source' = s.source_id
             ORDER BY j3.creado_en DESC LIMIT 1)         AS comprobando
      FROM raw.raw_sources s
      LEFT JOIN ops.adaptador a ON a.source_id = s.source_id
      LEFT JOIN LATERAL (
             SELECT r.status, r.started_at FROM staging.normalization_runs r
              WHERE r.source_id = s.source_id
              ORDER BY r.started_at DESC LIMIT 1) ur ON true
      LEFT JOIN LATERAL (
             SELECT r.validations FROM staging.normalization_runs r
              WHERE r.source_id = s.source_id AND r.status = 'published'
              ORDER BY r.started_at DESC LIMIT 1) up ON true
      LEFT JOIN LATERAL (
             SELECT j.estado, j.creado_en FROM ops.job j
              WHERE j.comando <> 'watch'
                AND j.args->>'source' = s.source_id
              ORDER BY j.creado_en DESC LIMIT 1) uj ON true
     ORDER BY s.priority NULLS LAST, s.source_id
  `;

  return rows.map((r) => ({
    source_id: String(r.source_id),
    nombre: String(r.nombre),
    provider: String(r.provider ?? ""),
    ingestion_status: r.ingestion_status as FuenteEstado["ingestion_status"],
    descarte_motivo: String(r.descarte_motivo ?? ""),
    licencia: String(r.licencia ?? ""),
    licencia_ok: Boolean(r.licencia_ok),
    tiene_adaptador: Boolean(r.tiene_adaptador),
    soporta_descubrimiento: Boolean(r.soporta_descubrimiento),
    update_frequency: (r.update_frequency as string) ?? null,
    prioridad: r.prioridad == null ? null : Number(r.prioridad),
    series_catalogadas: num(r.series_catalogadas),
    series_publicadas: num(r.series_publicadas),
    observaciones: num(r.observaciones),
    sin_mapear: num(r.sin_mapear),
    filtradas: num(r.filtradas),
    ultima_captura: iso(r.ultima_captura),
    ultimo_run_estado: (r.ultimo_run_estado as FuenteEstado["ultimo_run_estado"]) ?? null,
    ultimo_run_en: iso(r.ultimo_run_en),
    ultimo_job_estado: (r.ultimo_job_estado as FuenteEstado["ultimo_job_estado"]) ?? null,
    ultimo_job_en: iso(r.ultimo_job_en),
    job_activo: r.job_activo == null ? null : Number(r.job_activo),
    comprobando: r.comprobando == null ? null : Number(r.comprobando),
  }));
}

const VISTA_CALENDARIO = "v_calendario";

/**
 * La vigilancia de cada fuente, de `ops.v_calendario` (migración 146 de la ingesta).
 *
 * Va APARTE de `getFuentes`, nunca como JOIN: la app y la ingesta se despliegan por
 * separado y esta vista puede no existir todavía. Si faltara, un JOIN tiraría la
 * pantalla entera por una columna que es un extra. Aquí solo se traga el
 * `42P01` de ESA vista (ver `conVistaOpcional`); cualquier otro error sube.
 * Las columnas van explícitas: si la vista cambiara, falla fuerte (`42703`) en
 * vez de pintar basura.
 */
export async function getVigilancia(): Promise<{
  datos: Map<string, Vigilancia>;
  disponible: boolean;
}> {
  return conVistaOpcional(
    async () => {
      const rows = await sql<Record<string, unknown>[]>`
        SELECT source_id, estado_vigilancia, metodo, intervalo_dias, periodo_dias,
               vigilada, ultima_comprobacion, proxima_comprobacion, vencida,
               dias_vencida, retraso_dias, ultimo_resultado, ultimo_cambio_en,
               requiere_revision, motivo_revision, errores_consecutivos,
               ultimo_error, job_id
          FROM ops.v_calendario
      `;
      return new Map(rows.map((r) => [String(r.source_id), aVigilancia(r)]));
    },
    new Map<string, Vigilancia>(),
    VISTA_CALENDARIO,
  );
}

function aVigilancia(r: Record<string, unknown>): Vigilancia {
  const n = (v: unknown) => (v == null ? null : Number(v));
  return {
    estado_vigilancia: r.estado_vigilancia as Vigilancia["estado_vigilancia"],
    metodo: (r.metodo as Vigilancia["metodo"]) ?? null,
    intervalo_dias: n(r.intervalo_dias),
    periodo_dias: n(r.periodo_dias),
    vigilada: Boolean(r.vigilada),
    ultima_comprobacion: iso(r.ultima_comprobacion),
    proxima_comprobacion: iso(r.proxima_comprobacion),
    vencida: Boolean(r.vencida),
    dias_vencida: n(r.dias_vencida),
    retraso_dias: n(r.retraso_dias),
    ultimo_resultado: (r.ultimo_resultado as Vigilancia["ultimo_resultado"]) ?? null,
    ultimo_cambio_en: iso(r.ultimo_cambio_en),
    requiere_revision: Boolean(r.requiere_revision),
    motivo_revision: (r.motivo_revision as string) ?? null,
    errores_consecutivos: num(r.errores_consecutivos),
    ultimo_error: (r.ultimo_error as string) ?? null,
    job_id: n(r.job_id),
  };
}

/** Runs por fuente y día de los últimos 30, para la tira de la matriz. */
async function getDias(): Promise<Map<string, DiaRuns[]>> {
  const rows = await sql<
    { source_id: string; dia: string; publicados: string; fallidos: string }[]
  >`
    SELECT source_id,
           (started_at AT TIME ZONE 'Europe/Madrid')::date::text AS dia,
           count(*) FILTER (WHERE status = 'published') AS publicados,
           count(*) FILTER (WHERE status = 'failed')    AS fallidos
      FROM staging.normalization_runs
     WHERE started_at > now() - interval '30 days'
     GROUP BY 1, 2
  `;
  const mapa = new Map<string, DiaRuns[]>();
  for (const r of rows) {
    const lista = mapa.get(r.source_id) ?? [];
    lista.push({ dia: r.dia, publicados: num(r.publicados), fallidos: num(r.fallidos) });
    mapa.set(r.source_id, lista);
  }
  return mapa;
}

const CAMPOS_JOB = sql`
  id, comando, args, estado, origen, solicitado_por, creado_en, iniciado_en,
  finalizado_en, lineas_log, ultima_linea, exit_code, error_resumen, resumen
`;

async function getJobs(): Promise<{ activos: JobResumen[]; recientes: JobResumen[] }> {
  const [activos, recientes] = await Promise.all([
    sql<Record<string, unknown>[]>`
      SELECT ${CAMPOS_JOB} FROM ops.job
       WHERE estado IN ('queued','claimed','running')
       ORDER BY prioridad, creado_en`,
    sql<Record<string, unknown>[]>`
      SELECT ${CAMPOS_JOB} FROM ops.job
       WHERE estado NOT IN ('queued','claimed','running')
       ORDER BY creado_en DESC LIMIT 20`,
  ]);
  return { activos: activos.map(aJob), recientes: recientes.map(aJob) };
}

/** Runs de la última semana para el timeline. El tope evita que una jornada de
 *  reingesta masiva devuelva miles de barras que no caben en la pantalla. */
async function getRuns(): Promise<RunResumen[]> {
  const rows = await sql<Record<string, unknown>[]>`
    SELECT id, source_id, status, started_at, finished_at, job_id, validations
      FROM staging.normalization_runs
     WHERE started_at > now() - interval '7 days'
     ORDER BY started_at DESC
     LIMIT 500
  `;
  return rows.map((r) => ({
    id: String(r.id),
    source_id: String(r.source_id),
    status: r.status as RunResumen["status"],
    started_at: iso(r.started_at) ?? "",
    finished_at: iso(r.finished_at),
    job_id: r.job_id == null ? null : Number(r.job_id),
    validations: (r.validations as Record<string, unknown>) ?? null,
  }));
}

export async function getResumenProcesos(): Promise<ResumenProcesos> {
  // Todo en paralelo y en un solo tick: los widgets tienen que mostrar el mismo
  // instante o el "vistazo" deja de ser fiable.
  const [embudo, pulso, fuentes, vigilancia, dias, jobs, runs] = await Promise.all([
    getEmbudo(),
    getPulso(),
    getFuentes(),
    getVigilancia(),
    getDias(),
    getJobs(),
    getRuns(),
  ]);

  return {
    generado_en: new Date().toISOString(),
    embudo,
    pulso,
    fuentes: fuentes.map((f) => ({
      ...f,
      vigilancia: vigilancia.datos.get(f.source_id) ?? null,
      dias: dias.get(f.source_id) ?? [],
    })),
    vigilancia_disponible: vigilancia.disponible,
    jobs_activos: jobs.activos,
    jobs_recientes: jobs.recientes,
    runs,
  };
}

// ── Utilidades ────────────────────────────────────────────────────────────────

function iso(v: unknown): string | null {
  if (v == null) return null;
  return v instanceof Date ? v.toISOString() : String(v);
}

function aJob(r: Record<string, unknown>): JobResumen {
  return {
    id: Number(r.id),
    comando: String(r.comando),
    args: (r.args as Record<string, unknown>) ?? {},
    estado: r.estado as JobResumen["estado"],
    origen: String(r.origen),
    solicitado_por: String(r.solicitado_por),
    creado_en: iso(r.creado_en) ?? "",
    iniciado_en: iso(r.iniciado_en),
    finalizado_en: iso(r.finalizado_en),
    lineas_log: num(r.lineas_log),
    ultima_linea: (r.ultima_linea as string) ?? null,
    exit_code: r.exit_code == null ? null : Number(r.exit_code),
    error_resumen: (r.error_resumen as string) ?? null,
    resumen: (r.resumen as Record<string, number>) ?? null,
  };
}
