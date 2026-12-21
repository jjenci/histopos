// ─────────────────────────────────────────────────────────────────────────────
// LA LECTURA de observaciones de `/api/datos` (generalización, fase 4, D2): un plan (una edición, un
// nivel, una variante, una frecuencia y unos periodos, de `resolver.ts`) contra
// `indicadores.observacion`, filtrado por el ámbito o por las entidades de `u=`.
//
//   · UN VALOR POR ENTIDAD Y PERIODO (`DISTINCT ON (o.entidad_id, o.periodo) … fs.id`): la serie de
//     menor id gana, como hoy, pero por ENTIDAD y no por código (API-77): dos códigos de la misma
//     ubicación ya no son dos filas, y un código repetido en dos entidades ya no se come una.
//   · EL ÁMBITO: las observaciones de entidades cuya unidad en la cartografía cuelga del ámbito
//     (`geo.ubicacion_nivel.camino`, por la canónica de la 171), y el ámbito mismo. En la raíz, todo.
//   · `regla=vigente`: cada entidad su ÚLTIMO periodo de los del plan (los de la edición hasta el
//     tiempo pedido), no uno común; con la herencia del margen, si no tiene ninguno, el primero de los
//     posteriores al tiempo que trae el plan (`PlanLectura.posteriores`).
//   · RESPUESTAS GRANDES: en modo array y por lotes (`cursor`, `LOTE_FILAS`): cada lote se vuelca en
//     las columnas de la respuesta y se suelta, sin un objeto por fila ni el resultado entero a la vez.
//
// Lo REPARTIDO a las fronteras de la época (143) lleva su procedencia (`repartosDe`, copia de
// `queries.ts`), con una consulta más solo si alguna fila lo es. Nada de aquí nombra un indicador,
// un nivel ni una fuente.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { separarDimensiones } from "@/lib/core/claveIndicador";
import { leerProxyReparto, type Procedencia, type Repartido } from "@/lib/core/procedencia";
import { condServible } from "./licencia";
import type { PlanLectura } from "./resolver";

type Fragmento = ReturnType<typeof sql>;
type Textos = Record<string, string>;

/** Filas por lote del cursor. */
export const LOTE_FILAS = 50_000;

/**
 * «La serie tiene esta expresión» sobre la columna `col`: copia de `condDimensiones` de
 * `lib/queries.ts` (contención, los ejes cuya ausencia es un valor y el defecto del indicador en los
 * ejes que no se nombran, leído de la BD en la misma consulta).
 */
export function condExpresion(col: Fragmento, dims: Textos | null | undefined, indicador: string): Fragmento {
  const { contiene: cont, ausentes } = separarDimensiones(dims);
  let frag = sql`${col} @> ${sql.json(cont as never)}`;
  for (const eje of ausentes) frag = sql`${frag} AND (${col} ->> ${eje}) IS NULL`;
  const pedido = sql.json((dims ?? {}) as never);
  return sql`${frag} AND NOT EXISTS (
    SELECT 1 FROM indicadores.indicador i, jsonb_each_text(i.expresion_defecto) d
     WHERE i.codigo = ${indicador}
       AND NOT (${pedido}::jsonb ? d.key)
       AND (${col} ->> d.key) IS DISTINCT FROM d.value)`;
}

/** Dónde se lee: todo (la raíz), lo que cuelga de unas unidades de una cartografía, o unas entidades. */
export type FiltroUbicaciones =
  | { tipo: "todo" }
  | {
      tipo: "anclas";
      cartografia: string;
      anclas: readonly number[];
      entidades: readonly number[];
      /** Solo las unidades de esta profundidad (las del nivel que se lee); sin ella, todas. */
      profundidad?: number | null;
      /** Las anclas son países: se busca por `pais_id` (índice btree) en vez de por el camino. */
      porPais?: boolean;
      /** La cartografía tiene unidades que no son la entidad del dato (171): se pasa a su canónica. */
      canonicas?: boolean;
    }
  | { tipo: "entidades"; entidades: readonly number[] };

/**
 * La condición de que la entidad `col` (canónica) esté en el filtro: es una de `entidades` o la
 * canónica de una unidad de la cartografía cuyo camino pasa por alguna de las `anclas`.
 */
export function condUbicaciones(col: Fragmento, f: FiltroUbicaciones): Fragmento {
  if (f.tipo === "todo") return sql`true`;
  const ids = f.entidades as number[];
  if (f.tipo === "entidades") return sql`${col} = ANY(${ids}::bigint[])`;
  // Sin unidades ajenas a la entidad del dato, la unidad es la entidad (sin cruzar con geo.entidad);
  // bajo un país, su `pais_id`; y en una lectura de un nivel, solo su profundidad.
  const unidad = f.canonicas === false ? sql`u.entidad_id` : sql`coalesce(e.canonica_id, u.entidad_id)`;
  const canon = f.canonicas === false ? sql`` : sql`JOIN geo.entidad e ON e.id = u.entidad_id`;
  const dentro = f.porPais
    ? sql`u.pais_id = ANY(${f.anclas as number[]}::bigint[])`
    : sql`u.camino && ${f.anclas as number[]}::bigint[]`;
  const profundidad = f.profundidad != null ? sql`AND u.profundidad = ${f.profundidad}::int` : sql``;
  return sql`(${col} = ANY(${ids}::bigint[]) OR ${col} IN (
    SELECT ${unidad}
      FROM geo.ubicacion_nivel u
      ${canon}
     WHERE u.cartografia_id = ${f.cartografia} AND u.vigencia @> current_date
       AND ${dentro} ${profundidad}))`;
}

/**
 * Una fila leída, en el orden de las columnas de `consultaLectura`: entidad, código, periodo, valor,
 * serie, cálculo de la serie, id de la observación, captura y tipo de dato.
 */
export type FilaLectura = [
  entidad: number,
  codigo: string | null,
  periodo: string,
  valor: number,
  serie: number,
  calculo: string | null,
  obs: string,
  snapshot: string | null,
  tipoDato: string | null,
];

/** La consulta de un plan sin reconstruir nada. */
export function consultaLectura(p: {
  indicador: string;
  dimensiones: Textos | undefined;
  plan: PlanLectura;
  filtro: FiltroUbicaciones;
  vigente: boolean;
  /** Con la captura y el tipo de dato de cada observación (`procedencia=1`). */
  procedencia?: boolean;
  /**
   * Las filas por su código (en la colación de la BD), luego por entidad y periodo: el orden de
   * `/api/indicadores` (su adaptador, D3), que ordenaba por el código guardado. Sin esto, por entidad.
   */
  porCodigo?: boolean;
}) {
  const { plan } = p;
  // Lo que solo hace falta a veces no viaja: el id de la observación, solo si es repartida (para su
  // procedencia); la captura y el tipo de dato, solo con `procedencia=1`.
  const captura = p.procedencia
    ? sql`o.snapshot_id::text AS snapshot, o.tipo_dato`
    : sql`NULL::text AS snapshot, NULL::text AS tipo_dato`;
  const periodos = plan.periodos;
  // Herencia `datasetQueNoAplicaSinFiltro` (D3): la lectura de hoy sin fuente (`getObservaciones` con
  // `resolverFuente` nulo): todas las ediciones, una fila por CÓDIGO (la serie de menor id), sin ámbito
  // y con el predicado de servicio por serie (aquí las series no son todas de una edición). Ya en el
  // orden de hoy, por código.
  if (plan.todas) {
    return sql`
    SELECT DISTINCT ON (o.codigo_ine)
           o.entidad_id::float8 AS entidad, trim(o.codigo_ine) AS codigo, o.periodo, o.valor::float8 AS valor,
           fs.id::float8 AS serie, fs.calculo, CASE WHEN fs.calculo = 'repartido' THEN o.id::text END AS obs, ${captura}
      FROM indicadores.observacion o
      JOIN indicadores.fuente_serie fs ON fs.id = o.serie_id
      LEFT JOIN raw.raw_sources rs ON rs.source_id = fs.source_id
     WHERE fs.indicador = ${p.indicador} AND o.nivel = ${plan.nivelObs} AND o.periodo = ANY(${periodos}::text[])
       AND o.valor IS NOT NULL AND o.codigo_ine IS NOT NULL
       AND fs.metadata @> ${sql.json(plan.variante as never)}
       AND ${condExpresion(sql`fs.dimensiones`, p.dimensiones, p.indicador)}
       ${condServible()}
     ORDER BY o.codigo_ine, fs.id`;
  }
  const filtros = sql`fs.indicador = ${p.indicador} AND fs.source_id = ${plan.sourceId}
       AND fs.frecuencia = ${plan.frecuencia}
       AND o.nivel = ${plan.nivelObs}`;
  const resto = sql`o.valor IS NOT NULL AND o.entidad_id IS NOT NULL
       AND fs.metadata @> ${sql.json(plan.variante as never)}
       AND ${condExpresion(sql`fs.dimensiones`, p.dimensiones, p.indicador)}
       AND ${condUbicaciones(sql`o.entidad_id`, p.filtro)}`;
  const columnas = sql`o.entidad_id::float8 AS entidad, trim(o.codigo_ine) AS codigo, o.periodo, o.valor::float8 AS valor,
           fs.id::float8 AS serie, fs.calculo, CASE WHEN fs.calculo = 'repartido' THEN o.id::text END AS obs, ${captura}`;
  let q;
  if (p.vigente) {
    // Con `vigente`, cada entidad el último periodo del plan que tenga (los periodos van en orden) y,
    // con periodos posteriores al tiempo (con el `margen` de la petición, los `posteriores`
    // últimos), solo si no tiene ninguno hasta el tiempo, el PRIMERO de esos.
    //
    // El puesto de cada periodo en el plan (`pos`) se calcula UNA vez por fila, dentro de una barrera
    // (OFFSET 0), y el periodo NO filtra en el índice. Medido con la sentencia preparada (D13b, ronda
    // 1): con `o.periodo = ANY(<los ~400 periodos>)` en el WHERE, el plan genérico (desde la sexta
    // ejecución en una conexión) lo usaba como condición del índice por serie y lo expandía en ~400
    // sondeos por serie: los asentamientos de 2026 pasaban de 1,2 s a 10 s. Y repetir
    // `array_position` en el orden lo calculaba tres veces por fila.
    const hasta = periodos.length - (plan.posteriores ?? 0);
    q = sql`
    SELECT DISTINCT ON (x.entidad) x.entidad, x.codigo, x.periodo, x.valor, x.serie, x.calculo, x.obs, x.snapshot, x.tipo_dato
      FROM (
        SELECT ${columnas}, array_position(${periodos}::text[], o.periodo) AS pos
          FROM indicadores.observacion o
          JOIN indicadores.fuente_serie fs ON fs.id = o.serie_id
         WHERE ${filtros}
           AND ${resto}
        OFFSET 0) x
     WHERE x.pos IS NOT NULL
     ORDER BY x.entidad, x.pos > ${hasta}::int, CASE WHEN x.pos > ${hasta}::int THEN x.pos ELSE -x.pos END, x.serie`;
  } else {
    q = sql`
    SELECT DISTINCT ON (o.entidad_id, o.periodo) ${columnas}
      FROM indicadores.observacion o
      JOIN indicadores.fuente_serie fs ON fs.id = o.serie_id
     WHERE ${filtros} AND o.periodo = ANY(${periodos}::text[])
       AND ${resto}
     ORDER BY o.entidad_id, o.periodo, fs.id`;
  }
  // El `DISTINCT ON` exige ordenar por entidad dentro; el orden por código va fuera (mismas columnas).
  return p.porCodigo ? sql`SELECT * FROM (${q}) x ORDER BY x.codigo, x.entidad, x.periodo` : q;
}

interface ConsultaEnLotes {
  values(): ConsultaEnLotes;
  cursor?(n: number): AsyncIterable<unknown[][]>;
  then: PromiseLike<unknown[]>["then"];
}

/**
 * Las filas de una consulta en modo array, por lotes de `LOTE_FILAS` (`cursor`), a `alRecibir`.
 * Un fallo a mitad sube tal cual: quien llama no sirve nada (todo o nada, un 503).
 */
export async function filasEnLotes(consulta: unknown, alRecibir: (fila: unknown[]) => void): Promise<number> {
  const q = (consulta as ConsultaEnLotes).values();
  let n = 0;
  if (typeof q.cursor === "function") {
    for await (const lote of q.cursor(LOTE_FILAS)) {
      for (const fila of lote) {
        alRecibir(fila);
        n++;
      }
    }
    return n;
  }
  const filas = (await q) as unknown[][];
  for (const fila of filas) {
    alRecibir(fila);
    n++;
  }
  return n;
}

// ─── Lo repartido ────────────────────────────────────────────────────────────

type RepartoRow = {
  observacion_id: string;
  metodo: string;
  cobertura: number;
  n_origenes: number;
  origenes:
    | { entidad_id: number; codigo: string; nombre?: string | null; peso: number; valor?: number | null; metodo?: string | null }[]
    | null;
  proxy: unknown;
};

const METODOS_REPARTO = new Set<Repartido["metodo"]>(["area", "proxy", "manual", "mixto"]);

/**
 * La procedencia de las observaciones REPARTIDAS a las fronteras de la época, por id (la que
 * estaba en `lib/queries.ts` hasta D3; sin la tabla, de una BD anterior a la 143, «sin detalle»).
 */
export async function repartosDe(ids: string[]): Promise<Map<string, Procedencia>> {
  const out = new Map<string, Procedencia>();
  if (ids.length === 0) return out;
  let rows: RepartoRow[];
  try {
    rows = await sql<RepartoRow[]>`
      SELECT r.observacion_id::text AS observacion_id, r.metodo,
             r.cobertura::float8 AS cobertura, r.n_origenes, r.origenes,
             to_jsonb(r) -> 'proxy' AS proxy
        FROM indicadores.observacion_reparto r
       WHERE r.observacion_id = ANY(${ids}::bigint[])`;
  } catch (e) {
    if (typeof e === "object" && e !== null && (e as { code?: unknown }).code === "42P01") return out;
    throw e;
  }
  for (const r of rows) {
    const origenes = (r.origenes ?? []).map((o) => ({
      entidadId: Number(o.entidad_id),
      codigo: o.codigo,
      ...(o.nombre ? { nombre: o.nombre } : {}),
      peso: Number(o.peso),
      ...(o.valor != null ? { valor: Number(o.valor) } : {}),
      ...(o.metodo ? { metodo: o.metodo } : {}),
    }));
    const proxy = leerProxyReparto(r.proxy);
    out.set(r.observacion_id, {
      tipo: "repartido",
      metodo: METODOS_REPARTO.has(r.metodo as Repartido["metodo"]) ? (r.metodo as Repartido["metodo"]) : "mixto",
      cobertura: r.cobertura,
      nOrigenes: r.n_origenes,
      ...(origenes.length > 0 ? { origenes } : {}),
      ...(proxy ? { proxy } : {}),
    });
  }
  return out;
}
