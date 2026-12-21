// ─────────────────────────────────────────────────────────────────────────────
// Encolar, consultar y cancelar jobs.
//
// La app **nunca ejecuta**: escribe una fila en `ops.job` y ahí acaba su poder.
// Quien decide qué es ejecutable es la lista blanca de `worker.COMANDOS`, en
// Python. Aquí solo se comprueba lo que la BD ya sabe (`ops.comando`), para dar
// un 400 útil en vez de encolar algo que el worker rechazará dos segundos
// después. No es la barrera de seguridad, es cortesía con quien usa la UI.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import type { JobResumen } from "../tipos";
import { validarArgs } from "../argsJob";

export interface ComandoCatalogo {
  clave: string;
  label: string;
  descripcion: string;
  categoria: string;
  params: ParamCatalogo[];
  escribe: boolean;
  concurrente: boolean;
}

export interface ParamCatalogo {
  nombre: string;
  flag: string;
  tipo: "str" | "int" | "bool" | "enum_fuente";
  requerido?: boolean;
  opciones?: string[];
  default?: unknown;
  ayuda?: string;
}

export async function listarComandos(): Promise<ComandoCatalogo[]> {
  const rows = await sql<Record<string, unknown>[]>`
    SELECT clave, label, descripcion, categoria, params, escribe, concurrente
      FROM ops.comando
     WHERE activo = true
     ORDER BY orden, clave
  `;
  return rows.map((r) => ({
    clave: String(r.clave),
    label: String(r.label),
    descripcion: String(r.descripcion ?? ""),
    categoria: String(r.categoria),
    params: (r.params as ParamCatalogo[]) ?? [],
    escribe: Boolean(r.escribe),
    concurrente: Boolean(r.concurrente),
  }));
}

/** Fuentes con adaptador, para rellenar los desplegables de tipo `enum_fuente`. */
export async function listarFuentesLanzables(): Promise<string[]> {
  const rows = await sql<{ source_id: string }[]>`
    SELECT source_id FROM ops.adaptador ORDER BY source_id
  `;
  return rows.map((r) => r.source_id);
}

export class ComandoInvalidoError extends Error {}
export class YaEnCursoError extends Error {}

/**
 * Encola un job.
 *
 * `dedupe_key` es lo que impide que tres clics seguidos en ▸ lancen tres
 * ingestas de la misma fuente: hay un índice único parcial sobre los estados
 * vivos, así que el segundo intento choca en la BD, no en una comprobación
 * previa que podría colarse por carrera.
 */
export async function encolarJob(
  comando: string,
  args: Record<string, unknown>,
  solicitadoPor: string,
): Promise<JobResumen> {
  const [cmd] = await sql<{ clave: string; concurrente: boolean; params: ParamCatalogo[] | null }[]>`
    SELECT clave, concurrente, params FROM ops.comando WHERE clave = ${comando} AND activo = true
  `;
  if (!cmd) throw new ComandoInvalidoError(`El comando "${comando}" no existe o está desactivado`);

  // Contra el catálogo: parámetros que existen, del tipo que son y con los
  // obligatorios puestos. De paso se normalizan, que es lo que hace que la clave de
  // deduplicación no se pueda esquivar con un espacio de más en la fuente.
  const params = cmd.params ?? [];
  const fuentes = params.some((p) => p.tipo === "enum_fuente") ? await listarFuentesLanzables() : [];
  const validos = validarArgs(params, args, fuentes);
  if (!validos.ok) throw new ComandoInvalidoError(validos.motivo);
  args = validos.args;

  const fuente = typeof args.source === "string" ? args.source : null;
  const dedupe = cmd.concurrente ? null : [comando, fuente ?? ""].join(":");

  try {
    const [row] = await sql<Record<string, unknown>[]>`
      INSERT INTO ops.job (comando, args, origen, solicitado_por, dedupe_key)
      VALUES (${comando}, ${sql.json(args as Record<string, string | number | boolean>)},
              'web', ${solicitadoPor}, ${dedupe})
      RETURNING id, comando, args, estado, origen, solicitado_por, creado_en,
                iniciado_en, finalizado_en, lineas_log, ultima_linea, exit_code,
                error_resumen, resumen
    `;
    return aJob(row);
  } catch (e) {
    // 23505 = unique_violation, aquí solo puede venir de ux_job_dedupe.
    if (typeof e === "object" && e !== null && "code" in e && e.code === "23505") {
      throw new YaEnCursoError(
        fuente
          ? `Ya hay una ejecución de "${comando}" en curso para ${fuente}`
          : `Ya hay una ejecución de "${comando}" en curso`,
      );
    }
    throw e;
  }
}

export async function getJob(id: number): Promise<JobResumen | null> {
  const [row] = await sql<Record<string, unknown>[]>`
    SELECT id, comando, args, estado, origen, solicitado_por, creado_en, iniciado_en,
           finalizado_en, lineas_log, ultima_linea, exit_code, error_resumen, resumen
      FROM ops.job WHERE id = ${id}
  `;
  return row ? aJob(row) : null;
}

/**
 * Pide la cancelación. No mata nada: iza una bandera que el worker mira en cada
 * heartbeat (cada 2 s) y que él traduce a SIGTERM sobre el grupo de procesos.
 * Devuelve `false` si el job ya había terminado.
 */
export async function pedirCancelacion(id: number): Promise<boolean> {
  const filas = await sql`
    UPDATE ops.job SET cancel_solicitado = true
     WHERE id = ${id} AND estado IN ('queued','claimed','running')
  `;
  return filas.count > 0;
}

export interface LineaLog {
  id: number;
  ts: string;
  stream: string;
  linea: string;
}

/**
 * Cola del log desde un cursor. Polling incremental en vez de SSE: la consulta
 * usa `ix_job_log_cursor`, es trivial, no mantiene estado y sobrevive gratis a
 * reconexiones y a pestañas dormidas. SSE en Next dev con bind mount es frágil y
 * además retendría una conexión del pool de 10 por pestaña abierta.
 */
export async function colaLog(
  jobId: number,
  desde: number,
  limite = 500,
): Promise<LineaLog[]> {
  const rows = await sql<Record<string, unknown>[]>`
    SELECT id, ts, stream, linea
      FROM ops.job_log
     WHERE job_id = ${jobId} AND id > ${desde}
     ORDER BY id
     LIMIT ${limite}
  `;
  return rows.map((r) => ({
    id: Number(r.id),
    ts: r.ts instanceof Date ? r.ts.toISOString() : String(r.ts),
    stream: String(r.stream),
    linea: String(r.linea),
  }));
}

function aJob(r: Record<string, unknown>): JobResumen {
  const iso = (v: unknown) =>
    v == null ? null : v instanceof Date ? v.toISOString() : String(v);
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
    lineas_log: Number(r.lineas_log ?? 0),
    ultima_linea: (r.ultima_linea as string) ?? null,
    exit_code: r.exit_code == null ? null : Number(r.exit_code),
    error_resumen: (r.error_resumen as string) ?? null,
    resumen: (r.resumen as Record<string, number>) ?? null,
  };
}
