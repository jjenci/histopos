// ─────────────────────────────────────────────────────────────────────────────
// DTOs de la sección /ingesta. Espejo de lo que devuelven las rutas de
// `app/api/ingesta/**`; no se mezclan con `lib/types.ts`, que es el vocabulario
// del explorador (dato × ubicación × tiempo) y no tiene por qué conocer la
// tubería que lo alimenta.
// ─────────────────────────────────────────────────────────────────────────────

/** Estado operativo de una fuente. Los cuatro primeros son de esta pantalla
 *  («¿la queremos ingerir ahora?»); `descartada` NO: la escribe `catalog-load`
 *  desde `descarte_motivo` del CSV de fuentes, porque «esta fuente no publica
 *  series» describe a la fuente y no una decisión de calendario. */
export type EstadoIngestion =
  | "candidate"
  | "active"
  | "paused"
  | "retired"
  | "descartada";

export type EstadoRun =
  | "running"
  | "proposed"
  | "validated"
  | "rejected"
  | "published"
  | "failed";

export type EstadoJob =
  | "queued"
  | "claimed"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "timeout";

/** Cómo se pinta una fuente de un vistazo. Deliberadamente NO hay un estado
 *  derivado de `series_filtradas`: filtrar es "fuera de alcance", no un fallo. */
export type Salud = "ok" | "atencion" | "error" | "inactiva";

/** Estado de vigilancia de una fuente, ya resuelto por la vista `ops.v_calendario`
 *  (migración 146 de la ingesta). Es el primero que se cumpla, en este orden. */
export type EstadoVigilancia =
  | "sin_calendario"
  | "pausada"
  | "revision"
  | "error"
  | "vencida"
  | "retrasada"
  | "al_dia";

/** Cómo se detecta que una fuente ha publicado algo nuevo. `manual`: no se vigila,
 *  solo se calcula el retraso para que alguien la capture a mano. */
export type MetodoVigilancia = "head" | "api_fecha" | "release" | "reingesta" | "manual";

export type ResultadoVigilancia =
  | "baseline"
  | "sin_cambio"
  | "menor"
  | "estructural"
  | "nuevos_datos"
  | "correccion"
  | "posible_rotura_parser"
  | "error"
  | "sin_soporte";

/** Una fila de `ops.v_calendario` (sin `source_id`, que es la clave del mapa).
 *  Los textos de "toca el …" y "retraso" se derivan en `lib/ingesta/estado.ts`. */
export interface Vigilancia {
  estado_vigilancia: EstadoVigilancia;
  metodo: MetodoVigilancia | null;
  intervalo_dias: number | null;
  /** Cada cuántos días publica la fuente. `null` = irregular: no hay retraso que calcular. */
  periodo_dias: number | null;
  /** Calendario activo y fuente `active`. */
  vigilada: boolean;
  ultima_comprobacion: string | null;
  proxima_comprobacion: string | null;
  vencida: boolean;
  dias_vencida: number | null;
  /** Días desde la última captura menos `periodo_dias` (negativo: faltan días). */
  retraso_dias: number | null;
  ultimo_resultado: ResultadoVigilancia | null;
  ultimo_cambio_en: string | null;
  requiere_revision: boolean;
  motivo_revision: string | null;
  errores_consecutivos: number;
  ultimo_error: string | null;
  /** Último job que el watcher encoló para esta fuente. */
  job_id: number | null;
}

/** Un día de la tira de 30: solo lo justo para elegir un color. */
export interface DiaRuns {
  dia: string;
  publicados: number;
  fallidos: number;
}

export interface FuenteEstado {
  source_id: string;
  nombre: string;
  provider: string;
  ingestion_status: EstadoIngestion;
  /** Por qué se descartó. No vacío si y solo si `ingestion_status` es
   *  `descartada`: lo garantiza un CHECK, para que no haya descartes mudos. */
  descarte_motivo: string;
  licencia: string;
  /** El CHECK de `raw_sources` ya impide activar sin licencia; esto detecta la
   *  fuente catalogada con licencia de relleno ("pendiente", "unknown"). */
  licencia_ok: boolean;
  tiene_adaptador: boolean;
  soporta_descubrimiento: boolean;
  update_frequency: string | null;
  prioridad: number | null;

  series_catalogadas: number;
  series_publicadas: number;
  observaciones: number;
  /** `staging.unmapped_raw_records` sin revisar: la cola humana. */
  sin_mapear: number;
  /** Series fuera de alcance. Se muestra en gris, nunca como aviso. */
  filtradas: number;

  ultima_captura: string | null;
  ultimo_run_estado: EstadoRun | null;
  ultimo_run_en: string | null;
  /** Los fallos de captura no dejan run (no hay snapshot al que colgarlo), solo
   *  job. Sin esto, una fuente que ni se deja descargar parecería sana. */
  ultimo_job_estado: EstadoJob | null;
  ultimo_job_en: string | null;
  /** Job de ingesta vivo de esta fuente. Excluye los `watch`: una comprobación
   *  no es una ingesta y no debe bloquear ▸ ni enmascarar su último fallo. */
  job_activo: number | null;
  /** Job `watch` vivo de esta fuente (una comprobación en curso). */
  comprobando: number | null;
  /** `null` si la vista `ops.v_calendario` no existe todavía (falta la 146). */
  vigilancia: Vigilancia | null;

  dias: DiaRuns[];
}

export interface Embudo {
  /** Sin las descartadas: el embudo mide lo que puede acabar en el mapa. */
  catalogadas: number;
  /** Evaluadas y fuera: no son un hueco por llenar, y por eso van aparte. */
  descartadas: number;
  con_adaptador: number;
  con_series: number;
  series_publicadas: number;
}

export interface Pulso {
  ultima_captura: string | null;
  jobs_fallidos_7d: number;
  sin_mapear_total: number;
}

export interface JobResumen {
  id: number;
  comando: string;
  args: Record<string, unknown>;
  estado: EstadoJob;
  origen: string;
  solicitado_por: string;
  creado_en: string;
  iniciado_en: string | null;
  finalizado_en: string | null;
  lineas_log: number;
  ultima_linea: string | null;
  exit_code: number | null;
  error_resumen: string | null;
  resumen: Record<string, number> | null;
}

export interface RunResumen {
  id: string;
  source_id: string;
  status: EstadoRun;
  started_at: string;
  finished_at: string | null;
  job_id: number | null;
  validations: Record<string, unknown> | null;
}

export interface ResumenProcesos {
  /** Todos los widgets pintan el mismo instante: es lo que hace fiable un
   *  vistazo. Por eso la ruta hace las consultas juntas y devuelve esto. */
  generado_en: string;
  embudo: Embudo;
  pulso: Pulso;
  fuentes: FuenteEstado[];
  /** `false` cuando falta la migración 146 (vista `ops.v_calendario`): la pantalla
   *  sigue viva y simplemente no enseña la vigilancia. */
  vigilancia_disponible: boolean;
  jobs_activos: JobResumen[];
  jobs_recientes: JobResumen[];
  runs: RunResumen[];
}

/** Lo que devuelven las rutas cuando faltan las migraciones 037+. Los dos repos
 *  se despliegan por separado, así que este caso pasa de verdad. */
export interface EsquemaPendiente {
  error: "esquema_pendiente";
  message: string;
}

// ── Metamodelo ────────────────────────────────────────────────────────────────

export type TipoCampo =
  | "texto"
  | "texto_largo"
  | "entero"
  | "numero"
  | "booleano"
  | "fecha"
  | "fecha_hora"
  | "enum"
  | "referencia"
  | "json"
  | "uuid"
  | "geometria";

export interface OpcionesCampo {
  max?: number;
  min?: number;
  patron?: string;
  decimales?: number;
  /** Para `enum`. */
  valores?: { valor: string; label?: string }[];
  /** Para `referencia`: clave del objeto destino. */
  objeto?: string;
}

export interface MetaCampo {
  id: number;
  objeto_id: number;
  clave: string;
  label: string;
  tipo: TipoCampo;
  columna_fisica: string | null;
  requerido: boolean;
  unico: boolean;
  indexado: boolean;
  solo_lectura: boolean;
  por_defecto: unknown;
  opciones: OpcionesCampo;
  ayuda: string;
  orden: number;
  en_listado: boolean;
  ancho_listado: number | null;
  activo: boolean;
  /** Se sirve en la ficha pública del agente (`meta.campo.publico`, migración 185). */
  publico: boolean;
}

export interface MetaObjeto {
  id: number;
  clave: string;
  label_sing: string;
  label_plur: string;
  clase: "mapeado" | "nativo";
  esquema_fisico: string | null;
  tabla_fisica: string | null;
  vista_lectura: string | null;
  pk_fisica: string[];
  particionada_por: string | null;
  filtro_obligatorio: string[];
  entity_type: string | null;
  nivel_key: string | null;
  campo_etiqueta: string | null;
  campo_orden: string | null;
  orden_desc: boolean;
  icono: string | null;
  descripcion: string;
  grupo: "bruto" | "canonico" | "operacion" | "nativo";
  gestionado_por: "ingesta" | "web" | "mixto";
  editable: boolean;
  borrable: boolean;
  soft_delete: boolean;
  /** NULL = la tabla nunca ha pasado por ANALYZE. Se muestra "sin estimar", no 0. */
  filas_estimadas: number | null;
  orden: number;
  activo: boolean;
  n_campos?: number;
}

// ── Linaje ────────────────────────────────────────────────────────────────────
//
// Aquí y no en `queries/linaje.ts` porque ese módulo importa `lib/db`, y un
// componente de cliente que importara de allí arrastraría `postgres` al bundle
// del navegador.

export interface NodoLinaje {
  tipo: "fuente" | "documento" | "snapshot" | "run" | "observacion";
  id: string;
  titulo: string;
  detalle: Record<string, unknown>;
}

export interface Linaje {
  nodos: NodoLinaje[];
  /** Cuando la tabla de origen no tiene columnas de linaje. */
  sin_linaje?: string;
}

export interface Consumidor {
  id: string;
  periodo: string;
  valor: number | null;
  codigo_ine: string | null;
  serie: string;
}

export interface PaginaRegistros {
  objeto: MetaObjeto;
  campos: MetaCampo[];
  filas: Record<string, unknown>[];
  /** Cursor keyset para la siguiente página; null si no hay más. */
  cursor: string | null;
  /** Aproximado, de pg_class.reltuples. */
  total_estimado: number | null;
}
