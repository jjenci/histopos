// El backlog de huecos de OHM (`hist.huecos_ohm()`, migración 154) para /admin/huecos-ohm.
//
// La función es pesada (7,8 s medidos con 4.800 lindes sintéticas): se calcula bajo
// demanda, con un tope de tiempo, una sola vez a la vez y con una caché en memoria
// del proceso. Sin la 154 responde «no disponible» y no la llama.

import { sql } from "@/lib/db";
import {
  LIMITE_HUECOS_DEFECTO,
  LIMITE_HUECOS_MAX,
  type Hueco,
  type RespuestaHuecos,
  type TipoHueco,
} from "@/lib/dominios/historico/huecosOhm";

export const TTL_CACHE_HUECOS_MS = 10 * 60 * 1000;
/** Tope de filas que se guardan en memoria (las de más puntos; los totales cuentan todas). */
const FILAS_MAX = 5000;

export class HuecosTimeout extends Error {
  constructor() {
    super("El cálculo del backlog tardó más de 60 s y se canceló. Inténtalo de nuevo o materialízalo desde la ingesta.");
    this.name = "HuecosTimeout";
  }
}

interface Calculo {
  t: number;
  /** Las `FILAS_MAX` primeras por puntos. */
  huecos: Hueco[];
  /** Por tipo, del cálculo COMPLETO (no de las filas guardadas). */
  totales: Record<string, number>;
  total: number;
}

/** Una fila de la consulta: el hueco y, repetidos en todas, los totales por tipo. */
type FilaHueco = Hueco & { totales_tipo: Record<string, number> | null };

let cache: Calculo | null = null;
let enCurso: Promise<Calculo> | null = null;

export function vaciarCacheHuecos(): void {
  cache = null;
  enCurso = null;
}

async function calcular(): Promise<Calculo> {
  try {
    const filas = await sql.begin(async (tx) => {
      await tx`SET LOCAL statement_timeout = '60s'`;
      // La función se evalúa UNA vez (CTE materializada): los totales por tipo salen
      // del conjunto completo, antes del LIMIT, y viajan en cada fila (es un InitPlan:
      // se calcula una vez). Si no hay ninguna fila, no hay nada que contar.
      return tx<FilaHueco[]>`
        WITH h AS MATERIALIZED (SELECT * FROM hist.huecos_ohm())
        SELECT tipo, accion, nombre, ref, relation_id, vigencia::text AS vigencia,
               anios::float8 AS anios, km2::float8 AS km2, km2_fuente, zoom_min,
               vecinas::int AS vecinas, cubierta_por,
               round(puntos, 2)::float8 AS puntos, facilidad::float8 AS facilidad,
               motivo, fixme, polity_id::text AS polity_id,
               (SELECT jsonb_object_agg(t.tipo, t.n)
                  FROM (SELECT todo.tipo, count(*)::int AS n FROM h AS todo GROUP BY todo.tipo) t) AS totales_tipo
          FROM h
         ORDER BY h.puntos DESC NULLS LAST
         LIMIT ${FILAS_MAX}
      `;
    });
    const totales = { ...(filas[0]?.totales_tipo ?? {}) };
    const total = Object.values(totales).reduce((a, n) => a + n, 0);
    const huecos = filas.map(({ totales_tipo: _fuera, ...hueco }) => {
      void _fuera;
      return hueco;
    });
    return { t: Date.now(), huecos, totales, total };
  } catch (e) {
    // 57014 = query_canceled (statement_timeout).
    if (typeof e === "object" && e !== null && (e as { code?: unknown }).code === "57014") throw new HuecosTimeout();
    throw e;
  }
}

/**
 * El backlog (filtrado por `tipo`, ordenado por puntos y recortado a `limite`), con
 * los totales por tipo del cálculo completo. `refrescar` salta la caché. Un `limite`
 * que no es un número (NaN, ±∞) cae al de defecto: si no, la lista salía vacía.
 */
export async function getHuecosOhm(opts: { tipo?: TipoHueco | null; limite?: number; refrescar?: boolean } = {}): Promise<RespuestaHuecos> {
  const pedido = Number.isFinite(opts.limite) ? Math.trunc(opts.limite!) : LIMITE_HUECOS_DEFECTO;
  const limite = Math.min(Math.max(1, pedido), LIMITE_HUECOS_MAX);
  const [{ ok }] = await sql<{ ok: boolean }[]>`SELECT to_regprocedure('hist.huecos_ohm()') IS NOT NULL AS ok`;
  if (!ok) return { disponible: false, motivo: "Falta la migración 154 (hist.huecos_ohm())." };

  let usadaCache = true;
  if (opts.refrescar || !cache || Date.now() - cache.t > TTL_CACHE_HUECOS_MS) {
    usadaCache = false;
    // Dos peticiones a la vez comparten el mismo cálculo.
    enCurso ??= calcular().finally(() => {
      enCurso = null;
    });
    cache = await enCurso;
  }
  const { t, huecos, totales, total } = cache;
  const visibles = (opts.tipo ? huecos.filter((h) => h.tipo === opts.tipo) : huecos).slice(0, limite);
  return { disponible: true, totales: { ...totales }, total, huecos: visibles, calculadoEn: new Date(t).toISOString(), cache: usadaCache };
}
